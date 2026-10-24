
import type {
    RiskDecision,
    RiskFinding,
    RiskLevel
} from "./risk.types.js";

export interface RiskScoreResult {
    riskScore: number;
    confidence: number;
    level: RiskLevel;
    decision: RiskDecision;
}

export function calculateRisk(
    findings: RiskFinding[],
    hasEvidence: boolean
): RiskScoreResult {
    const uniqueFindings = new Map<string, RiskFinding>();

    for (const finding of findings) {
        if (
            !Number.isFinite(finding.points) ||
            finding.points < 0 ||
            !Number.isFinite(finding.confidence) ||
            finding.confidence < 0 ||
            finding.confidence > 1
        ) {
            throw new Error(
                `Invalid risk finding: ${finding.code}`
            );
        }

        if (!uniqueFindings.has(finding.code)) {
            uniqueFindings.set(finding.code, finding);
        }
    }

    const reasons = [...uniqueFindings.values()];

    const riskScore = Math.min(
        100,
        reasons.reduce(
            (total, finding) => total + finding.points,
            0
        )
    );

    const confidence = reasons.length
        ? reasons.reduce(
            (total, finding) => total + finding.confidence,
            0
        ) / reasons.length
        : 0;

    let level: RiskLevel = "UNKNOWN";
    let decision: RiskDecision = "INSUFFICIENT_DATA";

    // Sem sinais de risco, não presumimos que a
    // infraestrutura seja segura nem perigosa.
    if (reasons.length > 0) {
        if (riskScore >= 85) level = "CRITICAL";
        else if (riskScore >= 65) level = "HIGH";
        else if (riskScore >= 35) level = "MEDIUM";
        else level = "LOW";

        if (riskScore >= 85) decision = "BLOCK_CANDIDATE";
        else if (riskScore >= 50) decision = "REVIEW";
        else decision = "MONITOR";
    }

    return {
        riskScore,
        confidence,
        level,
        decision
    };

}
