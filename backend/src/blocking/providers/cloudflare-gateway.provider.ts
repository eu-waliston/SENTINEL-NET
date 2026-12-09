import type { BlockingAssetType } from "../blocking.types";
import type {
  BlockingIndicator,
  ProviderSetupResult,
  ProviderSyncResult,
  ProviderRemovalResult,
} from "./blocking-provider.types";

const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";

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
    const response = await fetch(`${CLOUDFLARE_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const payload = (await response
      .json()
      .catch(() => null)) as CloudflareEnvelope<T> | null;

    if (!response.ok || !payload?.success) {
      const details =
        payload?.errors?.map((error) => error.message).join("; ") ||
        `HTTP ${response.status}`;

      throw new Error(`Cloudflare API error: ${details}`);
    }

    return payload;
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

  private async mergeListItems(
    listId: string,
    listName: string,
    indicators: BlockingIndicator[],
  ): Promise<number> {
    const itemsPath = `${this.accountPath()}/gateway/lists/${listId}/items`;

    const existingItems = await this.getAllPages<CloudflareListItem>(itemsPath);

    const merged = new Map<string, CloudflareListItem>();

    for (const item of existingItems) {
      if (!item.value) continue;

      merged.set(item.value.toLowerCase(), {
        value: item.value,
        description: item.description,
      });
    }

    for (const indicator of indicators) {
      const key = indicator.assetValue.toLowerCase();

      merged.set(key, {
        value: indicator.assetValue,
        description: `SentinelNet: ${indicator.reason}`,
      });
    }

    const items = Array.from(merged.values());

    if (items.length > 0) {
      await this.request(
        "PUT",
        `${this.accountPath()}/gateway/lists/${listId}`,
        {
          name: listName,
          description: "Managed by SentinelNet.",
          items,
        },
      );
    }

    return indicators.length;
  }

  async synchronize(
    indicators: BlockingIndicator[],
  ): Promise<ProviderSyncResult> {
    const setup = await this.provision();

    const domains = indicators.filter((item) => item.assetType === "DOMAIN");

    const ips = indicators.filter((item) => item.assetType === "IP");

    await this.mergeListItems(setup.domainListId, this.domainListName, domains);

    await this.mergeListItems(setup.ipListId, this.ipListName, ips);

    return {
      provider: "cloudflare-gateway",
      domainsSynced: domains.length,
      ipsSynced: ips.length,
      policiesEnabled: false,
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
