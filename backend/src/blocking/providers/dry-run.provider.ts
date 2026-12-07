import type {
  BlockingProvider,
  BlockingSimulationInput,
  BlockingSimulationResult,
} from "../blocking.types.js";

export const dryRunProvider: BlockingProvider = {
  name: "sentinelnet-dry-run",

  async simulate(
    input: BlockingSimulationInput,
  ): Promise<BlockingSimulationResult> {
    return {
      provider: this.name,
      mode: "DRY_RUN",
      action: "BLOCK",
      accepted: true,

      message: [
        "Blocking operation simulated successfully.",
        `Asset: ${input.assetType}:${input.assetValue}`,
        `Rule: ${input.ruleId}`,
        `Reason: ${input.reason}`,
        "No external blocking action was performed.",
      ].join(" "),

      simulatedAt: new Date(),
    };
  },
};
