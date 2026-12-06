import type {
    RDAPObservation
} from "../types/intelligence.types.js";

import type {
    IntelligenceSource
} from "../types/intelligence-source.types.js";

import { normalizeDomain } from "../utils/normalize.js";

interface RdapBootstrap {
    services: [string[], string[]][];
}

interface RdapResponse {
    handle?: string;
    ldhName?: string;
    nameservers?: {
        ldhName?: string;
    }[];
}

let bootstrapCache: {
    data: RdapBootstrap;
    expiresAt: number;
} | null = null;

const BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json";

const REQUEST_HEADERS = {
    Accept: "application/rdap+json, application/json",
    "User-Agent": "SentinelNet/1.0"
};

async function getBootstrap(): Promise<RdapBootstrap> {
    if (
        bootstrapCache &&
        bootstrapCache.expiresAt > Date.now()
    ) {
        return bootstrapCache.data;
    }

    const response = await fetch(BOOTSTRAP_URL, {
        headers: {
            Accept: "application/json",
            "User-Agent": "SentinelNet/1.0"
        },
        signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
        throw new Error(
            `IANA bootstrap request failed: HTTP ${response.status}`
        );
    }

    const data = await response.json() as RdapBootstrap;

    if (!Array.isArray(data.services)) {
        throw new Error("Invalid IANA RDAP bootstrap response");
    }

    const cacheControl = response.headers.get("cache-control");
    const maxAge = cacheControl?.match(/max-age=(\d+)/i);

    const expiresHeader = response.headers.get("expires");

    const ttl = maxAge
        ? Number(maxAge[1]) * 1000
        : expiresHeader
            ? Math.max(Date.parse(expiresHeader) - Date.now(), 0)
            : 6 * 60 * 60 * 1000;

    bootstrapCache = {
        data,
        expiresAt: Date.now() + (ttl || 60_000)
    };

    return data;
}

async function getRdapServers(domain: string): Promise<string[]> {
    const bootstrap = await getBootstrap();

    const matches = bootstrap.services.flatMap(
        ([domains, urls]) =>
            domains
                .filter((suffix) =>
                    domain === suffix ||
                    domain.endsWith(`.${suffix}`)
                )
                .map((suffix) => ({
                    suffix,
                    urls
                }))
    );

    // RFC 9224: utiliza a correspondência de domínio mais específica.
    matches.sort(
        (a, b) => b.suffix.length - a.suffix.length
    );

    const bestMatch = matches[0];

    if (!bestMatch) {
        throw new Error(
            `No RDAP server registered in IANA for domain: ${domain}`
        );
    }

    const secureUrls = bestMatch.urls.filter(
        (url) => url.startsWith("https://")
    );

    if (!secureUrls.length) {
        throw new Error(
            `No HTTPS RDAP server available for TLD: ${bestMatch.suffix}`
        );
    }

    return secureUrls;
}

async function queryRdap(
    baseUrl: string,
    domain: string
): Promise<RdapResponse> {
    const endpoint =
        `${baseUrl.replace(/\/+$/, "")}/domain/${encodeURIComponent(domain)}`;

    const response = await fetch(endpoint, {
        headers: REQUEST_HEADERS,
        signal: AbortSignal.timeout(12000)
    });

    if (!response.ok) {
        throw new Error(
            `RDAP server ${new URL(baseUrl).hostname} returned HTTP ${response.status}`
        );
    }

    return response.json() as Promise<RdapResponse>;
}

export async function collectRDAP(
    input: string
): Promise<RDAPObservation> {
    const domain = normalizeDomain(input);
    const servers = await getRdapServers(domain);

    let lastError: unknown;

    for (const server of servers) {
        try {
            const data = await queryRdap(server, domain);

            const nameservers = Array.isArray(data.nameservers)
                ? data.nameservers
                    .map((item) => item.ldhName)
                    .filter((value): value is string => Boolean(value))
                : [];

            return {
                query: domain,
                type: "DOMAIN",
                handle: data.handle,
                name: data.ldhName,
                nameservers,
                collectedAt: new Date(),
                source: new URL(server).hostname
            };
        } catch (error) {
            lastError = error;
        }
    }

    throw new Error(
        `All authoritative RDAP servers failed for ${domain}: ${
            lastError instanceof Error
                ? lastError.message
                : String(lastError)
        }`
    );
}

export const rdapSource: IntelligenceSource<RDAPObservation> = {
    name: "iana-rdap-bootstrap",

    async collect(target: string): Promise<RDAPObservation> {
        return collectRDAP(target);
    }
};