
import type {
    Request,
    Response,
    NextFunction
} from "express";

import mongoose from "mongoose";

import { RiskAssessment } from "../models/risk-assessment.model.js";
import { assessInfrastructureRisk } from "../services/risk.service.js";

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
