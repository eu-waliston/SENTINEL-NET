import type { BlockingAssetType } from "../blocking.types";
import type {
  BlockingIndicator,
  ProviderSetupResult,
  ProviderSyncResult,
  ProviderRemovalResult,
  ProviderDriftReport,
  ProviderReconciliationResult,
} from "./blocking-provider.types";

const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";
export const CLOUDFLARE_MAX_RETRIES = 3;

const CLOUDFLARE_BASE_DELAY_MS = 500;
const CLOUDFLARE_MAX_DELAY_MS = 30_000;
const CLOUDFLARE_REQUEST_TIMEOUT_MS = 15_000;
const MAX_INLINE_RETRY_AFTER_MS = 15_000;

export function isRetryableCloudflareStatus(status: number): boolean {
  return [408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524].includes(
    status,
  );
}

export function parseRetryAfterMs(
  value: string | null,
  now = Date.now(),
): number {
  if (!value) return 0;

  const seconds = Number(value);

  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }

  const date = Date.parse(value);

  if (Number.isNaN(date)) {
    return 0;
  }

  return Math.max(0, date - now);
}

export function calculateCloudflareRetryDelayMs(
  attempt: number,
  retryAfterMs = 0,
): number {
  const exponent = Math.max(0, Math.min(attempt - 1, 10));

  const exponentialDelay = Math.min(
    CLOUDFLARE_MAX_DELAY_MS,
    CLOUDFLARE_BASE_DELAY_MS * 2 ** exponent,
  );

  return Math.max(exponentialDelay, retryAfterMs);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class CloudflareApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly retryAfterMs = 0,
  ) {
    super(message);
    this.name = "CloudflareApiError";
  }
}

interface CloudflareError {
  code: number;
  message: string;
}

interface CloudflareEnvelope<T> {
  success: boolean;
  result: T;
  errors?: CloudflareError[];
  result_info?: {
    total_pages?: number;
  };
}

interface CloudflareList {
  id: string;
  name: string;
  type: string;
}

interface CloudflareRule {
  id: string;
  name: string;
}

interface CloudflareListItem {
  value: string;
  description?: string;
}

const SENTINELNET_ITEM_PREFIX = "SentinelNet:";

export interface ListReconciliationPlan {
  append: CloudflareListItem[];
  remove: string[];
  missing: string[];
  staleManaged: string[];
  desiredCount: number;
  observedCount: number;
  unmanagedPreserved: number;
}

export function buildListReconciliationPlan(
  existingItems: CloudflareListItem[],
  desiredIndicators: BlockingIndicator[],
): ListReconciliationPlan {
  const desired = new Map<string, BlockingIndicator>();

  for (const indicator of desiredIndicators) {
    const key = indicator.assetValue.trim().toLowerCase();

    if (!key) continue;

    if (!desired.has(key)) {
      desired.set(key, indicator);
    }
  }

  const observedValues = new Set(
    existingItems
      .filter((item) => Boolean(item.value))
      .map((item) => item.value.toLowerCase()),
  );

  const missing = [...desired.entries()]
    .filter(([key]) => !observedValues.has(key))
    .map(([, indicator]) => indicator);

  const desiredValues = new Set(desired.keys());

  const managedItems = existingItems.filter((item) =>
    item.description?.startsWith(SENTINELNET_ITEM_PREFIX),
  );

  const staleManaged = managedItems
    .filter((item) => !desiredValues.has(item.value.toLowerCase()))
    .map((item) => item.value);

  const unmanagedPreserved = existingItems.filter(
    (item) => !item.description?.startsWith(SENTINELNET_ITEM_PREFIX),
  ).length;

  return {
    append: missing.map((indicator) => ({
      value: indicator.assetValue,
      description: `${SENTINELNET_ITEM_PREFIX} ${indicator.reason}`,
    })),

    remove: staleManaged,
    missing: missing.map((indicator) => indicator.assetValue),
    staleManaged,

    desiredCount: desired.size,
    observedCount: existingItems.length,
    unmanagedPreserved,
  };
}

interface CloudflareRulePayload {
  action: "block";
  name: string;
  description: string;
  enabled: false;
  filters: ["dns"] | ["l4"];
  traffic: string;
  precedence: number;
}

export class CloudflareGatewayProvider {
  private readonly accountId: string;
  private readonly token: string;

  private readonly domainListName = "sentinelnet_domain_blocklist";
  private readonly ipListName = "sentinelnet_ip_blocklist";

  private readonly domainRuleName = "SentinelNet Managed - Domain Blocklist";

  private readonly ipRuleName = "SentinelNet Managed - IP Blocklist";

  constructor(accountId: string, token: string) {
    this.accountId = accountId;
    this.token = token;
  }

  static fromEnv(): CloudflareGatewayProvider {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const token = process.env.CLOUDFLARE_API_TOKEN?.trim();

    if (!accountId || !token) {
      throw new Error(
        "CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be configured.",
      );
    }

    return new CloudflareGatewayProvider(accountId, token);
  }

  private accountPath(): string {
    return `/accounts/${this.accountId}`;
  }

  private async requestEnvelope<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<CloudflareEnvelope<T>> {
    const normalizedMethod = method.toUpperCase();

    // Somente operações idempotentes recebem retry automático.
    const retrySafe = normalizedMethod === "GET" || normalizedMethod === "PUT";

    let attempt = 0;

    while (true) {
      attempt += 1;

      let response: Response;

      try {
        response = await fetch(`${CLOUDFLARE_API}${path}`, {
          method: normalizedMethod,
          headers: {
            Authorization: `Bearer ${this.token}`,
            "Content-Type": "application/json",
          },
          ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
          signal: AbortSignal.timeout(CLOUDFLARE_REQUEST_TIMEOUT_MS),
        });
      } catch (error) {
        if (!retrySafe || attempt > CLOUDFLARE_MAX_RETRIES) {
          throw error;
        }

        await wait(calculateCloudflareRetryDelayMs(attempt));

        continue;
      }

      const retryAfterMs = parseRetryAfterMs(
        response.headers.get("retry-after"),
      );

      if (
        retrySafe &&
        isRetryableCloudflareStatus(response.status) &&
        attempt <= CLOUDFLARE_MAX_RETRIES
      ) {
        if (retryAfterMs > MAX_INLINE_RETRY_AFTER_MS) {
          const payload = (await response
            .json()
            .catch(() => null)) as CloudflareEnvelope<T> | null;

          const details =
            payload?.errors?.map((error) => error.message).join("; ") ||
            `HTTP ${response.status}`;

          throw new CloudflareApiError(
            `Cloudflare temporarily unavailable: ${details}`,
            response.status,
            retryAfterMs,
          );
        }

        await wait(calculateCloudflareRetryDelayMs(attempt, retryAfterMs));

        continue;
      }

      const payload = (await response
        .json()
        .catch(() => null)) as CloudflareEnvelope<T> | null;

      if (!response.ok || !payload?.success) {
        const details =
          payload?.errors?.map((error) => error.message).join("; ") ||
          `HTTP ${response.status}`;

        throw new CloudflareApiError(
          `Cloudflare API error: ${details}`,
          response.status,
          retryAfterMs,
        );
      }

      return payload;
    }
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const response = await this.requestEnvelope<T>(method, path, body);

    return response.result;
  }

  private async getAllPages<T>(path: string): Promise<T[]> {
    const results: T[] = [];
    let page = 1;
    let totalPages = 1;

    do {
      const separator = path.includes("?") ? "&" : "?";

      const response = await this.requestEnvelope<T[]>(
        "GET",
        `${path}${separator}page=${page}&per_page=100`,
      );

      if (Array.isArray(response.result)) {
        results.push(...response.result);
      }

      totalPages = response.result_info?.total_pages ?? page;
      page += 1;
    } while (page <= totalPages);

    return results;
  }

  async healthCheck(): Promise<{ connected: true }> {
    await this.request<CloudflareList[]>(
      "GET",
      `${this.accountPath()}/gateway/lists?page=1&per_page=1`,
    );

    return { connected: true };
  }

  private async ensureList(
    name: string,
    type: "DOMAIN" | "IP",
  ): Promise<CloudflareList> {
    const path = `${this.accountPath()}/gateway/lists`;

    const lists = await this.getAllPages<CloudflareList>(path);

    const existing = lists.find((list) => list.name === name);

    if (existing) {
      if (existing.type !== type) {
        throw new Error(
          `Cloudflare list ${name} exists with an incompatible type.`,
        );
      }

      return existing;
    }

    const created = await this.request<CloudflareList>("POST", path, {
      name,
      type,
      description: `Managed by SentinelNet - ${type} threat indicators.`,
    });

    if (!created.id) {
      throw new Error(`Cloudflare did not return an ID for list ${name}.`);
    }

    return created;
  }

  private async ensureRule(
    name: string,
    payload: CloudflareRulePayload,
  ): Promise<CloudflareRule> {
    const path = `${this.accountPath()}/gateway/rules`;

    const rules = await this.getAllPages<CloudflareRule>(path);

    const existing = rules.find((rule) => rule.name === name);

    if (existing) {
      return this.request<CloudflareRule>(
        "PUT",
        `${path}/${existing.id}`,
        payload,
      );
    }

    return this.request<CloudflareRule>("POST", path, payload);
  }

  async provision(): Promise<ProviderSetupResult> {
    const domainList = await this.ensureList(this.domainListName, "DOMAIN");

    const ipList = await this.ensureList(this.ipListName, "IP");

    const domainRule = await this.ensureRule(this.domainRuleName, {
      action: "block",
      name: this.domainRuleName,
      description:
        "SentinelNet managed domain threat list. Activation requires review.",
      enabled: false,
      filters: ["dns"],
      traffic: `any(dns.domains[*] in $${domainList.id})`,
      precedence: 1000,
    });

    const ipRule = await this.ensureRule(this.ipRuleName, {
      action: "block",
      name: this.ipRuleName,
      description:
        "SentinelNet managed IP threat list. Activation requires review.",
      enabled: false,
      filters: ["l4"],
      traffic: `net.dst.ip in $${ipList.id}`,
      precedence: 1001,
    });

    return {
      provider: "cloudflare-gateway",
      domainListId: domainList.id,
      ipListId: ipList.id,
      domainRuleId: domainRule.id,
      ipRuleId: ipRule.id,
      policiesEnabled: false,
    };
  }

  private async findManagedList(
    name: string,
    expectedType: "DOMAIN" | "IP",
  ): Promise<CloudflareList> {
    const lists = await this.getAllPages<CloudflareList>(
      `${this.accountPath()}/gateway/lists`,
    );

    const list = lists.find((item) => item.name === name);

    if (!list) {
      throw new Error(
        `Cloudflare managed list not found: ${name}. Run setup first.`,
      );
    }

    if (list.type !== expectedType) {
      throw new Error(`Cloudflare list ${name} has an incompatible type.`);
    }

    return list;
  }

  private async prepareListReconciliation(
    listName: string,
    listType: "DOMAIN" | "IP",
    indicators: BlockingIndicator[],
  ) {
    const list = await this.findManagedList(listName, listType);

    const itemsPath = `${this.accountPath()}/gateway/lists/${list.id}/items`;

    const existingItems = await this.getAllPages<CloudflareListItem>(itemsPath);

    const plan = buildListReconciliationPlan(existingItems, indicators);

    return {
      list,
      itemsPath,
      plan,
    };
  }

  private toListDrift(plan: ListReconciliationPlan) {
    return {
      desiredCount: plan.desiredCount,
      observedCount: plan.observedCount,
      missing: plan.missing,
      staleManaged: plan.staleManaged,
      unmanagedPreserved: plan.unmanagedPreserved,
    };
  }

  private async applyListReconciliation(
    listId: string,
    plan: ListReconciliationPlan,
  ): Promise<void> {
    if (plan.append.length === 0 && plan.remove.length === 0) {
      return;
    }

    const payload: {
      append?: CloudflareListItem[];
      remove?: string[];
    } = {};

    if (plan.append.length > 0) {
      payload.append = plan.append;
    }

    if (plan.remove.length > 0) {
      payload.remove = plan.remove;
    }

    await this.request(
      "PATCH",
      `${this.accountPath()}/gateway/lists/${listId}`,
      payload,
    );
  }

  async inspectState(
    indicators: BlockingIndicator[],
  ): Promise<ProviderDriftReport> {
    const domains = indicators.filter((item) => item.assetType === "DOMAIN");

    const ips = indicators.filter((item) => item.assetType === "IP");

    const [domainState, ipState] = await Promise.all([
      this.prepareListReconciliation(this.domainListName, "DOMAIN", domains),

      this.prepareListReconciliation(this.ipListName, "IP", ips),
    ]);

    const domainDrift = this.toListDrift(domainState.plan);
    const ipDrift = this.toListDrift(ipState.plan);

    const hasDrift =
      domainDrift.missing.length > 0 ||
      domainDrift.staleManaged.length > 0 ||
      ipDrift.missing.length > 0 ||
      ipDrift.staleManaged.length > 0;

    return {
      provider: "cloudflare-gateway",
      status: hasDrift ? "DRIFT_DETECTED" : "IN_SYNC",
      domains: domainDrift,
      ips: ipDrift,
      checkedAt: new Date(),
    };
  }

  async reconcile(
    indicators: BlockingIndicator[],
  ): Promise<ProviderReconciliationResult> {
    const domains = indicators.filter((item) => item.assetType === "DOMAIN");

    const ips = indicators.filter((item) => item.assetType === "IP");

    const [domainState, ipState] = await Promise.all([
      this.prepareListReconciliation(this.domainListName, "DOMAIN", domains),

      this.prepareListReconciliation(this.ipListName, "IP", ips),
    ]);

    const beforeDomain = this.toListDrift(domainState.plan);
    const beforeIp = this.toListDrift(ipState.plan);

    const hasDrift =
      beforeDomain.missing.length > 0 ||
      beforeDomain.staleManaged.length > 0 ||
      beforeIp.missing.length > 0 ||
      beforeIp.staleManaged.length > 0;

    const before: ProviderDriftReport = {
      provider: "cloudflare-gateway",
      status: hasDrift ? "DRIFT_DETECTED" : "IN_SYNC",
      domains: beforeDomain,
      ips: beforeIp,
      checkedAt: new Date(),
    };

    // Corrige domínio e IP separadamente.
    // Uma falha parcial pode ser corrigida com nova execução.
    await this.applyListReconciliation(domainState.list.id, domainState.plan);

    await this.applyListReconciliation(ipState.list.id, ipState.plan);

    // Busca novamente o estado real no provedor.
    const after = await this.inspectState(indicators);

    if (after.status !== "IN_SYNC") {
      throw new Error(
        "Cloudflare reconciliation incomplete. Drift remains after applying changes.",
      );
    }

    const applied = {
      domainsAdded: domainState.plan.append.length,
      domainsRemoved: domainState.plan.remove.length,
      ipsAdded: ipState.plan.append.length,
      ipsRemoved: ipState.plan.remove.length,
    };

    return {
      provider: "cloudflare-gateway",
      status: hasDrift ? "RECONCILED" : "IN_SYNC",
      before,
      after,
      applied,
      policiesModified: false,
      reconciledAt: new Date(),
    };
  }

  async removeIndicator(
    assetType: BlockingAssetType,
    assetValue: string,
  ): Promise<ProviderRemovalResult> {
    const listName =
      assetType === "DOMAIN" ? this.domainListName : this.ipListName;

    const lists = await this.getAllPages<CloudflareList>(
      `${this.accountPath()}/gateway/lists`,
    );

    const list = lists.find((item) => item.name === listName);

    if (!list) {
      throw new Error(`Managed Cloudflare list not found: ${listName}`);
    }

    const itemsPath = `${this.accountPath()}/gateway/lists/${list.id}/items`;

    const existingItems = await this.getAllPages<CloudflareListItem>(itemsPath);

    const target = existingItems.find(
      (item) => item.value.toLowerCase() === assetValue.toLowerCase(),
    );

    if (!target) {
      return {
        provider: "cloudflare-gateway",
        assetType,
        assetValue,
        removed: false,
        message: "Indicator was not present in the managed list.",
        removedAt: new Date(),
      };
    }

    if (!target.description?.startsWith(SENTINELNET_ITEM_PREFIX)) {
      return {
        provider: "cloudflare-gateway",
        assetType,
        assetValue,
        removed: false,
        message:
          "Indicator belongs to an external provider or manual entry and was preserved.",
        removedAt: new Date(),
      };
    }

    await this.request<CloudflareList>(
      "PATCH",
      `${this.accountPath()}/gateway/lists/${list.id}`,
      {
        remove: [target.value],
      },
    );

    const remainingItems =
      await this.getAllPages<CloudflareListItem>(itemsPath);

    const stillExists = remainingItems.some(
      (item) => item.value.toLowerCase() === assetValue.toLowerCase(),
    );

    if (stillExists) {
      throw new Error(`Cloudflare did not remove indicator: ${assetValue}`);
    }

    return {
      provider: "cloudflare-gateway",
      assetType,
      assetValue,
      removed: true,
      message: "Indicator successfully removed from Cloudflare.",
      removedAt: new Date(),
    };
  }
}
