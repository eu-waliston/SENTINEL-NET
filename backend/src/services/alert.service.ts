import { Types } from "mongoose";
import { Alert, type AlertSeverity } from "../models/alert.model.js";
import { Anomaly } from "../models/anomaly.model.js";

function classifySeverity(category: string): AlertSeverity {
    switch (category) {
        case "TEMPORAL_ACTIVITY_BURST":
            return "HIGH";

        case "TEMPORAL_UNUSUAL_SILENCE":
        case "INFRASTRUCTURE_METADATA_CHANGED":
        case "RELATIONSHIP_REMOVED":
            return "MEDIUM";

        case "NEW_INFRASTRUCTURE":
            return "MEDIUM";

        case "RELATIONSHIP_ADDED":
            return "LOW";

        default:
            return "MEDIUM";
    }
}

export async function syncInfrastructureAlerts(
    infrastructureId: string
) {
    if (!Types.ObjectId.isValid(infrastructureId)) {
        throw new Error("Invalid infrastructure ID");
    }

    const anomalies = await Anomaly.find({ infrastructureId }).lean();

    const results = [];

    for (const anomaly of anomalies) {
        const resolved = anomaly.status === "RESOLVED";

        const alert = await Alert.findOneAndUpdate(
            { anomalyId: anomaly._id },
            {
                $set: {
                    infrastructureId: anomaly.infrastructureId,
                    category: anomaly.category,
                    title: anomaly.title,
                    description: anomaly.description,
                    severity: classifySeverity(anomaly.category),
                    firstDetectedAt: anomaly.firstDetectedAt,
                    lastDetectedAt: anomaly.lastDetectedAt,
                    occurrences: anomaly.occurrences,
                    ...(resolved
                        ? {
                            status: "RESOLVED",
                            resolvedAt: anomaly.lastDetectedAt
                        }
                        : {})
                },
                $setOnInsert: {
                    status: resolved ? "RESOLVED" : "UNREAD",
                    ...(resolved
                        ? { resolvedAt: anomaly.lastDetectedAt }
                        : {})
                }
            },
            {
                upsert: true,
                new: true,
                setDefaultsOnInsert: true
            }
        );

        results.push(alert);
    }

    return results;
}

export async function listAlerts(options?: {
    status?: "UNREAD" | "READ" | "RESOLVED";
    severity?: AlertSeverity;
    limit?: number;
}) {
    const filter: Record<string, unknown> = {};

    if (options?.status) {
        filter.status = options.status;
    }

    if (options?.severity) {
        filter.severity = options.severity;
    }

    const limit = Math.min(Math.max(options?.limit ?? 50, 1), 100);

    return Alert.find(filter)
        .populate("infrastructureId", "type value")
        .populate("anomalyId", "category fingerprint")
        .sort({ lastDetectedAt: -1 })
        .limit(limit)
        .lean();
}

export async function markAlertAsRead(alertId: string) {
    if (!Types.ObjectId.isValid(alertId)) {
        throw new Error("Invalid alert ID");
    }

    return Alert.findOneAndUpdate(
        {
            _id: alertId,
            status: "UNREAD"
        },
        {
            $set: {
                status: "READ",
                readAt: new Date()
            }
        },
        { new: true }
    );
}

export async function resolveAlert(alertId: string) {
    if (!Types.ObjectId.isValid(alertId)) {
        throw new Error("Invalid alert ID");
    }

    return Alert.findByIdAndUpdate(
        alertId,
        {
            $set: {
                status: "RESOLVED",
                resolvedAt: new Date()
            }
        },
        { new: true }
    );
}