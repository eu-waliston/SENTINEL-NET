import type {
    DashboardOverview,
    DashboardAlert,
    Infrastructure,
    AlertSeverity,
    AlertStatus
} from "./types";

const API_URL = (
    import.meta.env.VITE_API_URL ||
    "http://localhost:3000/api"
).replace(/\/$/, "");

interface ApiResponse<T> {
    success: boolean;
    data: T;
    message?: string;
    count?: number;
}

async function request<T>(
    path: string,
    options: RequestInit = {}
): Promise<T> {
    const response = await fetch(`${API_URL}${path}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    const payload = await response.json() as ApiResponse<T>;

    if (!response.ok || !payload.success) {
        throw new Error(
            payload.message || `API error: ${response.status}`
        );
    }

    return payload.data;
}

export function getDashboardOverview(days = 7) {
    return request<DashboardOverview>(
        `/dashboard/overview?days=${days}`
    );
}

export function getDashboardAlerts(filters?: {
    status?: AlertStatus;
    severity?: AlertSeverity;
    limit?: number;
}) {
    const params = new URLSearchParams();

    if (filters?.status) {
        params.set("status", filters.status);
    }

    if (filters?.severity) {
        params.set("severity", filters.severity);
    }

    params.set("limit", String(filters?.limit ?? 50));

    return request<DashboardAlert[]>(
        `/dashboard/alerts?${params.toString()}`
    );
}

export function getInfrastructure(limit = 100) {
    return request<Infrastructure[]>(
        `/infrastructure?limit=${limit}`
    );
}

export function markAlertRead(id: string) {
    return request<DashboardAlert>(
        `/dashboard/alerts/${id}/read`,
        { method: "PATCH" }
    );
}

export function resolveAlert(id: string) {
    return request<DashboardAlert>(
        `/dashboard/alerts/${id}/resolve`,
        { method: "PATCH" }
    );
}