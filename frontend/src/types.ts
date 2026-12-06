export type RiskLevel =
    | "UNKNOWN"
    | "LOW"
    | "MEDIUM"
    | "HIGH"
    | "CRITICAL";

export type AlertSeverity =
    | "INFO"
    | "LOW"
    | "MEDIUM"
    | "HIGH"
    | "CRITICAL";

export type AlertStatus =
    | "UNREAD"
    | "READ"
    | "RESOLVED";

export interface Infrastructure {
    _id: string;
    type: string;
    value: string;
    riskScore: number;
    firstSeen: string;
    lastSeen: string;
    tags: string[];
}

export interface InfrastructureReference {
    _id: string;
    type: string;
    value: string;
}

export interface DashboardAlert {
    _id: string;
    anomalyId: string;
    infrastructureId: InfrastructureReference | string;
    category: string;
    title: string;
    description: string;
    severity: AlertSeverity;
    status: AlertStatus;
    firstDetectedAt: string;
    lastDetectedAt: string;
    occurrences: number;
}

export interface DashboardOverview {
    generatedAt: string;

    summary: {
        totalInfrastructure: number;
        totalRelationships: number;
        totalAlerts: number;
        unreadAlerts: number;
        activeAlerts: number;
        criticalAlerts: number;
        totalAnomalies: number;
        assessedInfrastructure: number;
    };

    infrastructureTypes: Record<string, number>;
    relationshipTypes: Record<string, number>;
    riskDistribution: Record<RiskLevel, number>;

    activityTimeline: {
        date: string;
        observations: number;
    }[];

    recentAlerts: DashboardAlert[];
    recentInfrastructure: Infrastructure[];
}