
import type {
    Request,
    Response,
    NextFunction
} from "express";

import mongoose from "mongoose";

import { RiskAssessment } from "../models/risk-assessment.model.js";
import { assessInfrastructureRisk } from "../services/risk.service.js";
import { listPriorityQueue } from "../services/prioritization.service.js";
import { createAnalystAssistantBrief } from "../services/analyst-assistant.service.js";
import type { PriorityBand } from "../risk/risk.types.js";

export async function analyzeRisk(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        const { id } = req.params;

        if (typeof id !== "string" || !id.trim()) {
            res.status(400).json({
                success: false,
                message: "Invalid infrastructure ID"
            });
            return;
        }

        const result = await assessInfrastructureRisk(id);

        res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        next(error);
    }
}


const PRIORITY_BANDS: PriorityBand[] = [
    "P0_IMMEDIATE",
    "P1_URGENT",
    "P2_HIGH",
    "P3_NORMAL",
    "P4_BACKLOG"
];

export async function getRiskPriorities(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        const band = req.query.band;
        const limit = Number(req.query.limit ?? 50);

        if (
            band !== undefined &&
            (typeof band !== "string" || !PRIORITY_BANDS.includes(band as PriorityBand))
        ) {
            res.status(400).json({
                success: false,
                message: "Invalid priority band"
            });
            return;
        }

        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
            res.status(400).json({
                success: false,
                message: "Limit must be an integer between 1 and 100"
            });
            return;
        }

        const data = await listPriorityQueue({
            band: band as PriorityBand | undefined,
            limit
        });

        res.status(200).json({
            success: true,
            count: data.length,
            data
        });
    } catch (error) {
        next(error);
    }
}



export async function getAnalystAssistantBrief(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        const { id } = req.params;

        if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
            res.status(400).json({
                success: false,
                message: "Invalid infrastructure ID"
            });
            return;
        }

        const data = await createAnalystAssistantBrief(id);

        if (!data) {
            res.status(404).json({
                success: false,
                message: "Infrastructure or risk assessment not found. Run a risk analysis first."
            });
            return;
        }

        res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        next(error);
    }
}

export async function getRiskExplanation(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        const { id } = req.params;

        if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
            res.status(400).json({
                success: false,
                message: "Invalid infrastructure ID"
            });
            return;
        }

        const assessment = await RiskAssessment.findOne({
            infrastructureId: id,
            explainability: { $exists: true }
        })
            .sort({ evaluatedAt: -1 })
            .lean();

        if (!assessment?.explainability) {
            res.status(404).json({
                success: false,
                message: "No explainability report found. Run a risk analysis first."
            });
            return;
        }

        res.status(200).json({
            success: true,
            data: {
                infrastructureId: assessment.infrastructureId,
                evaluatedAt: assessment.evaluatedAt,
                riskScore: assessment.riskScore,
                confidence: assessment.confidence,
                level: assessment.level,
                decision: assessment.decision,
                contextualClassification: assessment.contextualClassification,
                explainability: assessment.explainability
            }
        });
    } catch (error) {
        next(error);
    }
}
