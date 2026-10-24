
import { Infrastructure } from "../models/infrastructure.model.js";
import { Relationship } from "../models/relationship.model.js";
import type { InfrastructureFeatures } from "./ml.service.js";

type PlainRecord = Record<string, unknown>;

function asRecord(value: unknown): PlainRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as PlainRecord
    : {};
}

function arrayLength(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

function uniqueStringCount(values: unknown[]): number {
  return new Set(
    values.filter((value): value is string =>
      typeof value === "string" && value.length > 0
    )
  ).size;
}

function hasConfirmedThreatTag(tags: unknown): boolean {
  return Array.isArray(tags) &&
    tags.some((tag) =>
      typeof tag === "string" &&
      tag.toLowerCase() === "confirmed-threat"
    );
}

function getDnsData(metadata: unknown, evidence: unknown[]): PlainRecord {
  const meta = asRecord(metadata);
  const dns = asRecord(meta.dns);

  if (Object.keys(dns).length > 0) return dns;

  const dnsEvidence = evidence.find((item) => {
    const entry = asRecord(item);
    return typeof entry.type === "string" &&
      entry.type.toLowerCase() === "dns";
  });

  return asRecord(asRecord(dnsEvidence).value);
}

export async function extractInfrastructureFeatures(
  infrastructureId: string
): Promise<InfrastructureFeatures> {
  const infrastructure = await Infrastructure.findById(infrastructureId).lean();

  if (!infrastructure) {
    throw new Error("Infrastructure not found");
  }

  const relationships = await Relationship.find({
    $or: [
      { source: infrastructure._id },
      { target: infrastructure._id }
    ]
  }).lean();

  const rootId = infrastructure._id.toString();

  const relatedIds = [
    ...new Set(
      relationships.map((relationship) =>
        relationship.source.toString() === rootId
          ? relationship.target.toString()
          : relationship.source.toString()
      )
    )
  ];

  const relatedNodes = await Infrastructure.find({
    _id: { $in: relatedIds }
  }).lean();

  const nodesById = new Map(
    relatedNodes.map((node) => [node._id.toString(), node])
  );

  const confirmedThreatLinks = relationships.filter((relationship) => {
    const relatedId =
      relationship.source.toString() === rootId
        ? relationship.target.toString()
        : relationship.source.toString();

    const relatedNode = nodesById.get(relatedId);
    const relationshipMetadata = asRecord(relationship.metadata);

    return relationshipMetadata.confirmedThreat === true ||
      hasConfirmedThreatTag(relatedNode?.tags);
  }).length;

  const metadata = asRecord(infrastructure.metadata);
  const evidence = Array.isArray(infrastructure.evidence)
    ? infrastructure.evidence as unknown[]
    : [];

  const dns = getDnsData(metadata, evidence);

  const dnsRecords = dns.records ?? dns.answers;
  const nameservers = dns.nameservers ?? metadata.nameservers;

  const certificateReuseCount = relationships.filter((relationship) => {
    const relatedId =
      relationship.source.toString() === rootId
        ? relationship.target.toString()
        : relationship.source.toString();

    const relatedNode = nodesById.get(relatedId);

    return relationship.type === "USES_CERTIFICATE" ||
      relatedNode?.type === "CERTIFICATE";
  }).length;

  const observationAgeDays = Math.max(
    0,
    (Date.now() - new Date(infrastructure.firstSeen).getTime()) /
      (1000 * 60 * 60 * 24)
  );

  return {
    relationship_count: relationships.length,
    distinct_related_nodes: relatedIds.length,
    confirmed_threat_links: confirmedThreatLinks,
    mean_relationship_confidence: relationships.length
      ? relationships.reduce(
          (total, relationship) => total + relationship.confidence,
          0
        ) / relationships.length
      : 0,
    dns_record_count: arrayLength(dnsRecords),
    nameserver_count: uniqueStringCount(
      Array.isArray(nameservers) ? nameservers : []
    ),
    certificate_reuse_count: certificateReuseCount,
    observation_age_days: Number.isFinite(observationAgeDays)
      ? observationAgeDays
      : 0
  };
}
