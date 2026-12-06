import { Infrastructure } from "../models/infrastructure.model.js";
import { Relationship } from "../models/relationship.model.js";
import { RiskAssessment } from "../models/risk-assessment.model.js";
import { Alert } from "../models/alert.model.js";
import { Anomaly } from "../models/anomaly.model.js";
import { InfrastructureObservation } from "../models/infrastructure-observation.model.js";

export async function getDashboardOverview(days = 7) {
    const since = new Date();
    since.setDate(since.getDate() - days);

    const [
        totalInfrastructure,
        infrastructureByType,
        totalRelationships,
        relationshipsByType,
        totalAlerts,
        unreadAlerts,
        criticalAlerts,
        activeAlerts,
        totalAnomalies,
        latestRiskAssessments,
        recentAlerts,
        recentInfrastructure,
        observations
    ] = await Promise.all([
        Infrastructure.countDocuments(),

        Infrastructure.aggregate([
            {
                $group: {
                    _id: "$type",
                    count: { $sum: 1 }
                }
            }
        ]),

        Relationship.countDocuments(),

        Relationship.aggregate([
            {
                $group: {
                    _id: "$type",
                    count: { $sum: 1 }
                }
            }
        ]),

        Alert.countDocuments(),

        Alert.countDocuments({
            status: "UNREAD"
        }),

        Alert.countDocuments({
            severity: "CRITICAL",
            status: { $ne: "RESOLVED" }
        }),

        Alert.countDocuments({
            status: { $ne: "RESOLVED" }
        }),

        Anomaly.countDocuments(),

        RiskAssessment.aggregate([
            { $sort: { evaluatedAt: -1 } },
            {
                $group: {
                    _id: "$infrastructureId",
                    level: { $first: "$level" },
                    riskScore: { $first: "$riskScore" }
                }
            },
            {
                $group: {
                    _id: "$level",
                    count: { $sum: 1 }
                }
            }
        ]),

        Alert.find()
            .populate("infrastructureId", "type value")
            .sort({ lastDetectedAt: -1 })
            .limit(8)
            .lean(),

        Infrastructure.find()
            .sort({ lastSeen: -1 })
            .limit(8)
            .select("type value riskScore firstSeen lastSeen tags")
            .lean(),

        InfrastructureObservation.aggregate([
            {
                $match: {
                    observedAt: { $gte: since }
                }
            },
            {
                $group: {
                    _id: {
                        $dateToString: {
                            format: "%Y-%m-%d",
                            date: "$observedAt",
                            timezone: "UTC"
                        }
                    },
                    count: { $sum: 1 }
                }
            },
            {
                $sort: { _id: 1 }
            }
        ])
    ]);

    const riskDistribution = {
        UNKNOWN: 0,
        LOW: 0,
        MEDIUM: 0,
        HIGH: 0,
        CRITICAL: 0
    };

    for (const item of latestRiskAssessments) {
        if (item._id in riskDistribution) {
            riskDistribution[
                item._id as keyof typeof riskDistribution
            ] = item.count;
        }
    }

    const infrastructureTypes = Object.fromEntries(
        infrastructureByType.map((item: { _id: string; count: number }) => [
            item._id,
            item.count
        ])
    );

    const relationshipTypes = Object.fromEntries(
        relationshipsByType.map((item: { _id: string; count: number }) => [
            item._id,
            item.count
        ])
    );

    const activityTimeline = Array.from(
        { length: days },
        (_, index) => {
            const date = new Date();
            date.setUTCDate(date.getUTCDate() - (days - 1 - index));

            const key = date.toISOString().slice(0, 10);

            const observation = observations.find(
                (item: { _id: string }) => item._id === key
            );

            return {
                date: key,
                observations: observation?.count ?? 0
            };
        }
    );

    return {
        generatedAt: new Date(),

        summary: {
            totalInfrastructure,
            totalRelationships,
            totalAlerts,
            unreadAlerts,
            activeAlerts,
            criticalAlerts,
            totalAnomalies,
            assessedInfrastructure: Object.values(riskDistribution)
                .reduce((total, count) => total + count, 0)
        },

        infrastructureTypes,
        relationshipTypes,
        riskDistribution,
        activityTimeline,

        recentAlerts,
        recentInfrastructure
    };
}