import { Infrastructure } from "../models/infrastructure.model.js";
import { RiskAssessment } from "../models/risk-assessment.model.js";
import type { PriorityBand } from "../risk/risk.types.js";

export interface PriorityQueueOptions {
  band?: PriorityBand;
  limit?: number;
}

export async function listPriorityQueue(options: PriorityQueueOptions = {}) {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);

  const latestAssessmentMatch: Record<string, unknown> = {
    prioritization: { $exists: true }
  };

  if (options.band) {
    latestAssessmentMatch["prioritization.band"] = options.band;
  }

  return RiskAssessment.aggregate([
    {
      $sort: {
        infrastructureId: 1,
        evaluatedAt: -1,
        _id: -1
      }
    },
    {
      $group: {
        _id: "$infrastructureId",
        assessment: { $first: "$$ROOT" }
      }
    },
    {
      $replaceRoot: {
        newRoot: "$assessment"
      }
    },
    {
      $match: latestAssessmentMatch
    },
    {
      $sort: {
        "prioritization.score": -1,
        evaluatedAt: -1
      }
    },
    {
      $limit: limit
    },
    {
      $lookup: {
        from: Infrastructure.collection.name,
        localField: "infrastructureId",
        foreignField: "_id",
        as: "infrastructure"
      }
    },
    {
      $unwind: {
        path: "$infrastructure",
        preserveNullAndEmptyArrays: true
      }
    },
    {
      $project: {
        _id: 1,
        infrastructureId: 1,
        riskScore: 1,
        confidence: 1,
        level: 1,
        decision: 1,
        contextualClassification: 1,
        prioritization: 1,
        evaluatedAt: 1,
        infrastructure: {
          type: "$infrastructure.type",
          value: "$infrastructure.value",
          tags: "$infrastructure.tags"
        }
      }
    }
  ]);
}
