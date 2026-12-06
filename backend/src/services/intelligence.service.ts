import { Infrastructure } from "../models/infrastructure.model.js";
import { Relationship } from "../models/relationship.model.js";

import { collectDNS } from "../collectors/dns.collector.js";
import { collectRDAP } from "../collectors/rdap.collector.js";

import { normalizeDomain } from "../utils/normalize.js";

import { updateBehaviorBaseline } from "./baseline.service.js";
import { recordInfrastructureChange } from "./infrastructure-change.service.js";

import { InfrastructureObservation } from "../models/infrastructure-observation.model.js";

import { discoverRelationship } from "./relationship-discovery.service.js";

import { detectTemporalAnomalies } from "./temporal-anomaly.service.js";

import { syncInfrastructureAlerts } from "./alert.service.js";

import type { RDAPObservation } from "../types/intelligence.types.js";

function getRDAPFingerprint(data: any): string {
  return JSON.stringify({
    query: data?.query,
    type: data?.type,
    handle: data?.handle,
    name: data?.name,
    country: data?.country,
    entities: [...(data?.entities ?? [])].sort(),
    nameservers: [...(data?.nameservers ?? [])].sort(),
  });
}

export async function analyzeDomain(input: string) {
  const domain = normalizeDomain(input);

  let rdapError: string | null = null;

  const rdapPromise = collectRDAP(domain).catch((error: unknown) => {
    rdapError = error instanceof Error ? error.message : String(error);

    console.warn(
      "[SentinelNet] RDAP unavailable. Continuing with DNS:",
      rdapError,
    );

    return null;
  });

  const [dnsResult, rdapResult] = await Promise.all([
    collectDNS(domain),
    rdapPromise,
  ]);

  const observedAt = dnsResult.collectedAt;

  /*
   * 1. DOMAIN
   */

  const existingDomain = await Infrastructure.findOne({
    type: "DOMAIN",
    value: domain,
  });

  const previousRDAP = existingDomain?.metadata?.rdap;

  const domainNode = await Infrastructure.findOneAndUpdate(
    {
      type: "DOMAIN",
      value: domain,
    },
    {
      $set: {
        lastSeen: observedAt,
        metadata: {
          ...(existingDomain?.metadata ?? {}),
          ...(rdapResult ? { rdap: rdapResult } : {}),
        },
      },
      $setOnInsert: {
        firstSeen: observedAt,
        riskScore: 0,
      },
    },
    {
      upsert: true,
      returnDocument: "after",
    },
  );

  const temporalAnomalies = await detectTemporalAnomalies(
    domainNode!._id.toString(),
  );

  if (!existingDomain) {
    await recordInfrastructureChange({
      infrastructureId: domainNode!._id.toString(),
      category: "NEW_INFRASTRUCTURE",
      title: "New domain discovered",
      description: `New domain infrastructure discovered: ${domain}`,
      added: [
        {
          type: "DOMAIN",
          value: domain,
        },
      ],
      observedAt,
    });
  } else if (
    rdapResult &&
    getRDAPFingerprint(previousRDAP) !== getRDAPFingerprint(rdapResult)
  ) {
    await recordInfrastructureChange({
      infrastructureId: domainNode!._id.toString(),
      category: "INFRASTRUCTURE_METADATA_CHANGED",
      title: "Domain metadata changed",
      description: `RDAP metadata changed for ${domain}`,
      added: [
        {
          type: "RDAP_CURRENT",
          value: getRDAPFingerprint(rdapResult),
        },
      ],
      removed: [
        {
          type: "RDAP_PREVIOUS",
          value: getRDAPFingerprint(previousRDAP),
        },
      ],
      observedAt,
    });
  }

  const previousObservation = await InfrastructureObservation.findOne({
    infrastructureId: domainNode!._id,
  }).sort({ observedAt: -1 });

  const previousDNSRecords =
    previousObservation?.records.filter(
      (record) => record.type === "A" || record.type === "AAAA",
    ) ?? [];

  const previousDNSKeys = new Set(
    previousDNSRecords.map(
      (record) => `${record.type}:${record.value.toLowerCase()}`,
    ),
  );

  const currentDNSKeys = new Set(
    dnsResult.records
      .filter((record) => record.type === "A" || record.type === "AAAA")
      .map((record) => `${record.type}:${record.value.toLowerCase()}`),
  );

  /*
   * 2. BEHAVIOR BASELINE
   */

  const baselineResult = await updateBehaviorBaseline({
    infrastructureId: domainNode!._id.toString(),
    observation: dnsResult,
  });

  /*
   * 3. PREVIOUS RELATIONSHIPS
   */

  const previousRelationships = await Relationship.find({
    source: domainNode!._id,
    type: "RESOLVES_TO",
  }).populate("target");

  const previousTargetIds = new Set(
    previousRelationships.map((relationship) => {
      const target = relationship.target as any;
      return target._id.toString();
    }),
  );

  /*
   * 4. DNS → IP
   */

  const currentTargetIds = new Set<string>();

  const infrastructureChanges = [];

  for (const record of dnsResult.records) {
    if (record.type !== "A" && record.type !== "AAAA") {
      continue;
    }

    const existingIP = await Infrastructure.findOne({
      type: "IP",
      value: record.value,
    });

    const ipNode = await Infrastructure.findOneAndUpdate(
      {
        type: "IP",
        value: record.value,
      },
      {
        $set: {
          lastSeen: observedAt,
        },
        $setOnInsert: {
          firstSeen: observedAt,
          riskScore: 0,
        },
      },
      {
        upsert: true,
        returnDocument: "after",
      },
    );

    const ipId = ipNode!._id.toString();

    currentTargetIds.add(ipId);

    /*
     * New infrastructure
     */

    if (!existingIP) {
      infrastructureChanges.push(
        recordInfrastructureChange({
          infrastructureId: ipId,
          category: "NEW_INFRASTRUCTURE",
          title: "New IP discovered",
          description: `New IP infrastructure discovered: ${record.value}`,
          added: [
            {
              type: "IP",
              value: record.value,
            },
          ],
          observedAt,
        }),
      );
    }

    /*
     * New relationship
     */

    if (!previousDNSKeys.has(`${record.type}:${record.value.toLowerCase()}`)) {
      infrastructureChanges.push(
        recordInfrastructureChange({
          infrastructureId: domainNode!._id.toString(),
          category: "RELATIONSHIP_ADDED",
          title: "New DNS relationship",
          description: `${domain} now resolves to ${record.value}`,
          added: [
            {
              type: `RESOLVES_TO_${record.type}`,
              value: record.value,
            },
          ],
          observedAt,
        }),
      );
    }

    await discoverRelationship({
      sourceId: domainNode!._id.toString(),
      targetId: ipNode!._id.toString(),
      type: "RESOLVES_TO",
      confidence: 1,
      observedAt,
      metadata: {
        source: "dns",
        recordType: record.type,
      },
    });
  }

  /*
   * 5. REMOVED DNS RELATIONSHIPS
   */

  const removedRecords = previousDNSRecords.filter(
    (record) =>
      !currentDNSKeys.has(`${record.type}:${record.value.toLowerCase()}`),
  );

  for (const record of removedRecords) {
    infrastructureChanges.push(
      recordInfrastructureChange({
        infrastructureId: domainNode!._id.toString(),
        category: "RELATIONSHIP_REMOVED",
        title: "DNS relationship removed",
        description: `${domain} no longer resolves to ${record.value}`,
        removed: [
          {
            type: `RESOLVES_TO_${record.type}`,
            value: record.value,
          },
        ],
        observedAt,
      }),
    );
  }

  const detectedChanges = await Promise.all(infrastructureChanges);

  const alerts = await syncInfrastructureAlerts(domainNode!._id.toString());

  return {
    domain: domainNode,
    dns: dnsResult,
    rdap: rdapResult,
    //baseline,
    //infrastructureChanges,
    //temporalAnomalies,
    alerts,
    baseline: baselineResult,
    infrastructureChanges: detectedChanges.filter(Boolean),
    temporalAnomalies,
    rdapError,
  };
}
