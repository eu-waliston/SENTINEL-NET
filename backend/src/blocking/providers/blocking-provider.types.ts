import type { BlockingAssetType } from "../blocking.types";

export interface BlockingIndicator {
  assetType: BlockingAssetType;
  assetValue: string;
  reason: string;
}

export interface ProviderSetupResult {
  provider: string;
  domainListId: string;
  ipListId: string;
  domainRuleId: string;
  ipRuleId: string;
  policiesEnabled: false;
}

export interface ProviderSyncResult {
  provider: string;
  domainsSynced: number;
  ipsSynced: number;
  policiesEnabled: false;
}

export interface ProviderRemovalResult {
  provider: string;
  assetType: BlockingAssetType;
  assetValue: string;
  removed: boolean;
  message: string;
  removedAt: Date;

  unblockedAt?: Date;
  unblockedBy?: string;
  unblockingReason?: string;
  providerRemovalResult?: ProviderRemovalResult;
}
