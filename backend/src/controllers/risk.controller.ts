
import type {
    Request,
    Response,
    NextFunction
} from "express";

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
