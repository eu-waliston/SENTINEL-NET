import { useCallback, useEffect, useMemo, useState } from "react";

import {
    Activity,
    AlertTriangle,
    ArrowDownRight,
    ArrowUpRight,
    Bell,
    Check,
    CheckCircle2,
    ChevronRight,
    CircleDot,
    Clock3,
    Database,
    Globe2,
    LayoutDashboard,
    LoaderCircle,
    Network,
    RefreshCw,
    Search,
    Server,
    Shield,
    ShieldAlert,
    ShieldCheck,
    X
} from "lucide-react";

import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis
} from "recharts";

import {
    getDashboardOverview,
    getDashboardAlerts,
    getInfrastructure,
    markAlertRead,
    resolveAlert
} from "./api";

import type {
    AlertSeverity,
    AlertStatus,
    DashboardAlert,
    DashboardOverview,
    Infrastructure
} from "./types";

type View = "overview" | "alerts" | "infrastructure";

const riskColors: Record<string, string> = {
    UNKNOWN: "#64748b",
    LOW: "#22c55e",
    MEDIUM: "#eab308",
    HIGH: "#f97316",
    CRITICAL: "#ef4444"
};

const severityLabels: Record<string, string> = {
    INFO: "Informativo",
    LOW: "Baixo",
    MEDIUM: "Médio",
    HIGH: "Alto",
    CRITICAL: "Crítico"
};

const statusLabels: Record<string, string> = {
    UNREAD: "Não lido",
    READ: "Lido",
    RESOLVED: "Resolvido"
};

function formatDate(value?: string) {
    if (!value) return "Não disponível";

    return new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
    }).format(new Date(value));
}

function formatDay(value: string) {
    return new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "short"
    }).format(new Date(`${value}T12:00:00`));
}

function getInfrastructureReference(
    alert: DashboardAlert
) {
    const reference = alert.infrastructureId;

    if (typeof reference === "string") {
        return reference;
    }

    return `${reference.type}: ${reference.value}`;
}

function SeverityBadge({
    severity
}: {
    severity: string;
}) {
    return (
        <span className={`badge severity-${severity.toLowerCase()}`}>
            {severityLabels[severity] ?? severity}
        </span>
    );
}

function StatusBadge({
    status
}: {
    status: string;
}) {
    return (
        <span className={`badge status-${status.toLowerCase()}`}>
            {statusLabels[status] ?? status}
        </span>
    );
}

function EmptyState({
    message
}: {
    message: string;
}) {
    return (
        <div className="empty-state">
            <CircleDot size={25} />
            <p>{message}</p>
        </div>
    );
}

function AlertCard({
    alert,
    onRead,
    onResolve
}: {
    alert: DashboardAlert;
    onRead?: (id: string) => void;
    onResolve?: (id: string) => void;
}) {
    return (
        <article className="alert-card">
            <div className={`alert-indicator indicator-${alert.severity.toLowerCase()}`} />

            <div className="alert-content">
                <div className="alert-heading">
                    <h3>{alert.title}</h3>
                    <div className="badge-group">
                        <SeverityBadge severity={alert.severity} />
                        <StatusBadge status={alert.status} />
                    </div>
                </div>

                <p className="alert-description">
                    {alert.description}
                </p>

                <div className="alert-meta">
                    <span>
                        <Server size={13} />
                        {getInfrastructureReference(alert)}
                    </span>

                    <span>
                        <Clock3 size={13} />
                        {formatDate(alert.lastDetectedAt)}
                    </span>

                    <span>
                        {alert.occurrences} ocorrência(s)
                    </span>
                </div>

                {(onRead || onResolve) && (
                    <div className="alert-actions">
                        {onRead && alert.status === "UNREAD" && (
                            <button
                                className="text-button"
                                onClick={() => onRead(alert._id)}
                            >
                                <Check size={14} />
                                Marcar como lido
                            </button>
                        )}

                        {onResolve && alert.status !== "RESOLVED" && (
                            <button
                                className="text-button resolve-button"
                                onClick={() => onResolve(alert._id)}
                            >
                                <CheckCircle2 size={14} />
                                Resolver
                            </button>
                        )}
                    </div>
                )}
            </div>
        </article>
    );
}

function MetricCard({
    label,
    value,
    icon: Icon,
    description,
    tone
}: {
    label: string;
    value: number;
    icon: typeof Shield;
    description: string;
    tone: string;
}) {
    return (
        <article className="metric-card">
            <div className="metric-top">
                <span>{label}</span>
                <div className={`metric-icon ${tone}`}>
                    <Icon size={19} />
                </div>
            </div>

            <strong>{value.toLocaleString("pt-BR")}</strong>

            <span className="metric-description">
                {description}
            </span>
        </article>
    );
}

export default function App() {
    const [activeView, setActiveView] = useState<View>("overview");

    const [overview, setOverview] =
        useState<DashboardOverview | null>(null);

    const [alerts, setAlerts] = useState<DashboardAlert[]>([]);
    const [infrastructure, setInfrastructure] = useState<Infrastructure[]>([]);

    const [days, setDays] = useState(7);
    const [alertStatus, setAlertStatus] = useState("");
    const [alertSeverity, setAlertSeverity] = useState("");
    const [search, setSearch] = useState("");

    const [loading, setLoading] = useState(true);
    const [loadingAlerts, setLoadingAlerts] = useState(false);
    const [loadingInfrastructure, setLoadingInfrastructure] = useState(false);

    const [apiConnected, setApiConnected] = useState(false);
    const [error, setError] = useState("");
    const [actionMessage, setActionMessage] = useState("");

    const loadOverview = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const data = await getDashboardOverview(days);
            setOverview(data);
            setApiConnected(true);
        } catch (err) {
            setApiConnected(false);
            setError(
                err instanceof Error
                    ? err.message
                    : "Não foi possível conectar à API."
            );
        } finally {
            setLoading(false);
        }
    }, [days]);

    const loadAlerts = useCallback(async () => {
        setLoadingAlerts(true);

        try {
            const data = await getDashboardAlerts({
                status: (alertStatus || undefined) as AlertStatus | undefined,
                severity: (alertSeverity || undefined) as AlertSeverity | undefined,
                limit: 100
            });

            setAlerts(data);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Erro ao carregar alertas."
            );
        } finally {
            setLoadingAlerts(false);
        }
    }, [alertStatus, alertSeverity]);

    const loadInfrastructure = useCallback(async () => {
        setLoadingInfrastructure(true);

        try {
            const data = await getInfrastructure(100);
            setInfrastructure(data);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Erro ao carregar infraestrutura."
            );
        } finally {
            setLoadingInfrastructure(false);
        }
    }, []);

    useEffect(() => {
        void loadOverview();
    }, [loadOverview]);

    useEffect(() => {
        if (activeView === "alerts") {
            void loadAlerts();
        }

        if (activeView === "infrastructure") {
            void loadInfrastructure();
        }
    }, [activeView, loadAlerts, loadInfrastructure]);

    const refreshCurrentView = () => {
        void loadOverview();

        if (activeView === "alerts") {
            void loadAlerts();
        }

        if (activeView === "infrastructure") {
            void loadInfrastructure();
        }
    };

    const handleReadAlert = async (id: string) => {
        try {
            await markAlertRead(id);
            setActionMessage("Alerta marcado como lido.");
            await Promise.all([loadAlerts(), loadOverview()]);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Não foi possível atualizar o alerta."
            );
        }
    };

    const handleResolveAlert = async (id: string) => {
        try {
            await resolveAlert(id);
            setActionMessage("Alerta resolvido.");
            await Promise.all([loadAlerts(), loadOverview()]);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Não foi possível resolver o alerta."
            );
        }
    };

    const filteredInfrastructure = useMemo(() => {
        const term = search.trim().toLowerCase();

        if (!term) return infrastructure;

        return infrastructure.filter((item) =>
            `${item.value} ${item.type} ${item.tags?.join(" ")}`
                .toLowerCase()
                .includes(term)
        );
    }, [infrastructure, search]);

    const filteredAlerts = useMemo(() => {
        const term = search.trim().toLowerCase();

        if (!term) return alerts;

        return alerts.filter((alert) =>
            `${alert.title} ${alert.description} ${alert.category} ${getInfrastructureReference(alert)}`
                .toLowerCase()
                .includes(term)
        );
    }, [alerts, search]);

    const infrastructureChart = Object.entries(
        overview?.infrastructureTypes ?? {}
    ).map(([type, count]) => ({
        type,
        count
    }));

    const riskChart = Object.entries(
        overview?.riskDistribution ?? {}
    )
        .filter(([, count]) => count > 0)
        .map(([level, count]) => ({
            level,
            count
        }));

    const navigation = [
        {
            id: "overview" as const,
            label: "Visão geral",
            icon: LayoutDashboard
        },
        {
            id: "infrastructure" as const,
            label: "Infraestrutura",
            icon: Network
        },
        {
            id: "alerts" as const,
            label: "Central de alertas",
            icon: Bell
        }
    ];

    return (
        <div className="app-shell">
            <aside className="sidebar">
                <div className="brand">
                    <div className="brand-symbol">
                        <ShieldCheck size={25} />
                    </div>

                    <div>
                        <strong>SENTINEL<span>NET</span></strong>
                        <small>THREAT INTELLIGENCE</small>
                    </div>
                </div>

                <div className="sidebar-label">WORKSPACE</div>

                <nav className="navigation">
                    {navigation.map((item) => {
                        const Icon = item.icon;

                        return (
                            <button
                                key={item.id}
                                className={`nav-item ${activeView === item.id ? "active" : ""}`}
                                onClick={() => {
                                    setActiveView(item.id);
                                    setSearch("");
                                    setError("");
                                    setActionMessage("");
                                }}
                            >
                                <Icon size={18} />
                                <span>{item.label}</span>

                                {item.id === "alerts" &&
                                    overview?.summary.unreadAlerts ? (
                                    <span className="nav-count">
                                        {overview.summary.unreadAlerts}
                                    </span>
                                ) : null}
                            </button>
                        );
                    })}
                </nav>

                <div className="sidebar-bottom">
                    <div className="system-card">
                        <div className="system-card-icon">
                            <Activity size={17} />
                        </div>

                        <div>
                            <strong>Monitoramento ativo</strong>
                            <span>Threat intelligence engine</span>
                        </div>

                        <span className="live-dot" />
                    </div>

                    <div className="sidebar-footer">
                        <span>SentinelNet</span>
                        <span>Dashboard v1.0</span>
                    </div>
                </div>
            </aside>

            <div className="main-column">
                <header className="topbar">
                    <div className="breadcrumb">
                        <span>SentinelNet</span>
                        <ChevronRight size={14} />
                        <strong>
                            {navigation.find(item => item.id === activeView)?.label}
                        </strong>
                    </div>

                    <div className="topbar-actions">
                        <div className={`connection-status ${apiConnected ? "connected" : "disconnected"}`}>
                            <span />
                            {apiConnected ? "API conectada" : "API desconectada"}
                        </div>

                        <button
                            className="icon-button"
                            onClick={refreshCurrentView}
                            title="Atualizar dados"
                            aria-label="Atualizar dados"
                        >
                            <RefreshCw size={17} />
                        </button>
                    </div>
                </header>

                <main className="main-content">
                    <div className="page-heading">
                        <div>
                            <div className="eyebrow">
                                <span className="eyebrow-line" />
                                SECURITY OPERATIONS CENTER
                            </div>

                            <h1>
                                {activeView === "overview" && "Visão geral"}
                                {activeView === "alerts" && "Central de alertas"}
                                {activeView === "infrastructure" && "Infraestrutura"}
                            </h1>

                            <p>
                                {activeView === "overview" &&
                                    "Acompanhe o estado da infraestrutura e a inteligência de ameaças."}
                                {activeView === "alerts" &&
                                    "Investigue, acompanhe e resolva eventos detectados."}
                                {activeView === "infrastructure" &&
                                    "Inventário de ativos monitorados pelo SentinelNet."}
                            </p>
                        </div>

                        {activeView === "overview" && (
                            <div className="range-control">
                                <span>Período</span>
                                <select
                                    value={days}
                                    onChange={(event) => setDays(Number(event.target.value))}
                                >
                                    <option value={7}>Últimos 7 dias</option>
                                    <option value={14}>Últimos 14 dias</option>
                                    <option value={30}>Últimos 30 dias</option>
                                    <option value={90}>Últimos 90 dias</option>
                                </select>
                            </div>
                        )}
                    </div>

                    {error && (
                        <div className="error-banner">
                            <AlertTriangle size={17} />
                            <span>{error}</span>
                            <button onClick={() => setError("")} aria-label="Fechar">
                                <X size={16} />
                            </button>
                        </div>
                    )}

                    {actionMessage && (
                        <div className="success-banner">
                            <CheckCircle2 size={16} />
                            {actionMessage}
                            <button onClick={() => setActionMessage("")} aria-label="Fechar">
                                <X size={16} />
                            </button>
                        </div>
                    )}

                    {activeView === "overview" && (
                        <>
                            {loading && !overview ? (
                                <div className="loading-state">
                                    <LoaderCircle className="spinner" size={25} />
                                    Carregando indicadores...
                                </div>
                            ) : overview ? (
                                <>
                                    <section className="metrics-grid">
                                        <MetricCard
                                            label="Infraestruturas"
                                            value={overview.summary.totalInfrastructure}
                                            icon={Globe2}
                                            description="Ativos identificados"
                                            tone="blue"
                                        />

                                        <MetricCard
                                            label="Relacionamentos"
                                            value={overview.summary.totalRelationships}
                                            icon={Network}
                                            description="Conexões mapeadas"
                                            tone="cyan"
                                        />

                                        <MetricCard
                                            label="Alertas ativos"
                                            value={overview.summary.activeAlerts}
                                            icon={Bell}
                                            description={`${overview.summary.unreadAlerts} não lidos`}
                                            tone="orange"
                                        />

                                        <MetricCard
                                            label="Alertas críticos"
                                            value={overview.summary.criticalAlerts}
                                            icon={ShieldAlert}
                                            description="Exigem atenção"
                                            tone="red"
                                        />
                                    </section>

                                    <section className="charts-grid">
                                        <article className="panel activity-panel">
                                            <div className="panel-heading">
                                                <div>
                                                    <h2>Atividade da infraestrutura</h2>
                                                    <p>Observações registradas no período</p>
                                                </div>

                                                <div className="panel-icon">
                                                    <Activity size={18} />
                                                </div>
                                            </div>

                                            <div className="chart-container">
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <AreaChart data={overview.activityTimeline}>
                                                        <defs>
                                                            <linearGradient id="activityGradient" x1="0" y1="0" x2="0" y2="1">
                                                                <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.24} />
                                                                <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                                                            </linearGradient>
                                                        </defs>

                                                        <CartesianGrid
                                                            stroke="#243044"
                                                            strokeDasharray="3 5"
                                                            vertical={false}
                                                        />

                                                        <XAxis
                                                            dataKey="date"
                                                            tickFormatter={formatDay}
                                                            stroke="#64748b"
                                                            tickLine={false}
                                                            axisLine={false}
                                                        />

                                                        <YAxis
                                                            stroke="#64748b"
                                                            tickLine={false}
                                                            axisLine={false}
                                                            allowDecimals={false}
                                                        />

                                                        <Tooltip
                                                            contentStyle={{
                                                                background: "#101b2b",
                                                                border: "1px solid #26364c",
                                                                borderRadius: 10,
                                                                color: "#e2e8f0"
                                                            }}
                                                            labelFormatter={(value) => formatDay(String(value))}
                                                        />

                                                        <Area
                                                            type="monotone"
                                                            dataKey="observations"
                                                            name="Observações"
                                                            stroke="#22d3ee"
                                                            strokeWidth={2.5}
                                                            fill="url(#activityGradient)"
                                                        />
                                                    </AreaChart>
                                                </ResponsiveContainer>
                                            </div>
                                        </article>

                                        <article className="panel risk-panel">
                                            <div className="panel-heading">
                                                <div>
                                                    <h2>Distribuição de risco</h2>
                                                    <p>Última avaliação por infraestrutura</p>
                                                </div>

                                                <div className="panel-icon">
                                                    <Shield size={18} />
                                                </div>
                                            </div>

                                            {riskChart.length ? (
                                                <>
                                                    <div className="risk-chart">
                                                        <ResponsiveContainer width="100%" height="100%">
                                                            <PieChart>
                                                                <Pie
                                                                    data={riskChart}
                                                                    dataKey="count"
                                                                    nameKey="level"
                                                                    innerRadius={58}
                                                                    outerRadius={85}
                                                                    paddingAngle={4}
                                                                    stroke="none"
                                                                >
                                                                    {riskChart.map((entry) => (
                                                                        <Cell
                                                                            key={entry.level}
                                                                            fill={riskColors[entry.level]}
                                                                        />
                                                                    ))}
                                                                </Pie>

                                                                <Tooltip
                                                                    contentStyle={{
                                                                        background: "#101b2b",
                                                                        border: "1px solid #26364c",
                                                                        borderRadius: 10
                                                                    }}
                                                                />
                                                            </PieChart>
                                                        </ResponsiveContainer>

                                                        <div className="risk-center">
                                                            <strong>
                                                                {overview.summary.assessedInfrastructure}
                                                            </strong>
                                                            <span>Avaliados</span>
                                                        </div>
                                                    </div>

                                                    <div className="risk-legend">
                                                        {riskChart.map((item) => (
                                                            <div key={item.level}>
                                                                <span>
                                                                    <i style={{ background: riskColors[item.level] }} />
                                                                    {item.level}
                                                                </span>
                                                                <strong>{item.count}</strong>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </>
                                            ) : (
                                                <EmptyState message="Nenhuma avaliação de risco disponível." />
                                            )}
                                        </article>
                                    </section>

                                    <section className="lower-grid">
                                        <article className="panel infrastructure-panel">
                                            <div className="panel-heading">
                                                <div>
                                                    <h2>Inventário por tipo</h2>
                                                    <p>Distribuição dos ativos identificados</p>
                                                </div>
                                            </div>

                                            {infrastructureChart.length ? (
                                                <div className="chart-container small-chart">
                                                    <ResponsiveContainer width="100%" height="100%">
                                                        <BarChart data={infrastructureChart} layout="vertical">
                                                            <CartesianGrid
                                                                stroke="#243044"
                                                                strokeDasharray="3 5"
                                                                horizontal={false}
                                                            />

                                                            <XAxis
                                                                type="number"
                                                                stroke="#64748b"
                                                                axisLine={false}
                                                                tickLine={false}
                                                                allowDecimals={false}
                                                            />

                                                            <YAxis
                                                                type="category"
                                                                dataKey="type"
                                                                stroke="#94a3b8"
                                                                axisLine={false}
                                                                tickLine={false}
                                                                width={100}
                                                            />

                                                            <Tooltip
                                                                contentStyle={{
                                                                    background: "#101b2b",
                                                                    border: "1px solid #26364c",
                                                                    borderRadius: 10
                                                                }}
                                                            />

                                                            <Bar
                                                                dataKey="count"
                                                                name="Ativos"
                                                                fill="#22d3ee"
                                                                radius={[0, 5, 5, 0]}
                                                                barSize={18}
                                                            />
                                                        </BarChart>
                                                    </ResponsiveContainer>
                                                </div>
                                            ) : (
                                                <EmptyState message="Nenhuma infraestrutura cadastrada." />
                                            )}
                                        </article>

                                        <article className="panel recent-alerts-panel">
                                            <div className="panel-heading">
                                                <div>
                                                    <h2>Alertas recentes</h2>
                                                    <p>Últimas detecções registradas</p>
                                                </div>

                                                <button
                                                    className="view-all-button"
                                                    onClick={() => setActiveView("alerts")}
                                                >
                                                    Ver todos
                                                    <ChevronRight size={15} />
                                                </button>
                                            </div>

                                            <div className="compact-alert-list">
                                                {overview.recentAlerts.length ? (
                                                    overview.recentAlerts.slice(0, 5).map((alert) => (
                                                        <div className="compact-alert" key={alert._id}>
                                                            <span className={`compact-dot indicator-${alert.severity.toLowerCase()}`} />

                                                            <div>
                                                                <strong>{alert.title}</strong>
                                                                <span>{getInfrastructureReference(alert)}</span>
                                                            </div>

                                                            <SeverityBadge severity={alert.severity} />
                                                        </div>
                                                    ))
                                                ) : (
                                                    <EmptyState message="Nenhum alerta registrado." />
                                                )}
                                            </div>
                                        </article>
                                    </section>

                                    <section className="panel latest-assets-panel">
                                        <div className="panel-heading">
                                            <div>
                                                <h2>Ativos recentemente observados</h2>
                                                <p>Últimas infraestruturas atualizadas</p>
                                            </div>

                                            <button
                                                className="view-all-button"
                                                onClick={() => setActiveView("infrastructure")}
                                            >
                                                Inventário completo
                                                <ChevronRight size={15} />
                                            </button>
                                        </div>

                                        <InfrastructureTable
                                            items={overview.recentInfrastructure}
                                        />
                                    </section>
                                </>
                            ) : (
                                <EmptyState message="Não foi possível carregar o Dashboard." />
                            )}
                        </>
                    )}

                    {activeView === "alerts" && (
                        <section className="panel page-panel">
                            <div className="list-toolbar">
                                <div className="search-box">
                                    <Search size={17} />
                                    <input
                                        value={search}
                                        onChange={(event) => setSearch(event.target.value)}
                                        placeholder="Buscar alertas..."
                                    />
                                </div>

                                <div className="filters">
                                    <select
                                        value={alertStatus}
                                        onChange={(event) => setAlertStatus(event.target.value)}
                                    >
                                        <option value="">Todos os estados</option>
                                        <option value="UNREAD">Não lidos</option>
                                        <option value="READ">Lidos</option>
                                        <option value="RESOLVED">Resolvidos</option>
                                    </select>

                                    <select
                                        value={alertSeverity}
                                        onChange={(event) => setAlertSeverity(event.target.value)}
                                    >
                                        <option value="">Todas as severidades</option>
                                        <option value="CRITICAL">Crítico</option>
                                        <option value="HIGH">Alto</option>
                                        <option value="MEDIUM">Médio</option>
                                        <option value="LOW">Baixo</option>
                                        <option value="INFO">Informativo</option>
                                    </select>
                                </div>
                            </div>

                            {loadingAlerts ? (
                                <div className="loading-state">
                                    <LoaderCircle className="spinner" size={24} />
                                    Carregando alertas...
                                </div>
                            ) : filteredAlerts.length ? (
                                <div className="alert-list">
                                    {filteredAlerts.map((alert) => (
                                        <AlertCard
                                            key={alert._id}
                                            alert={alert}
                                            onRead={handleReadAlert}
                                            onResolve={handleResolveAlert}
                                        />
                                    ))}
                                </div>
                            ) : (
                                <EmptyState message="Nenhum alerta encontrado para esses filtros." />
                            )}
                        </section>
                    )}

                    {activeView === "infrastructure" && (
                        <section className="panel page-panel">
                            <div className="list-toolbar">
                                <div className="search-box">
                                    <Search size={17} />
                                    <input
                                        value={search}
                                        onChange={(event) => setSearch(event.target.value)}
                                        placeholder="Buscar domínio, IP ou tipo..."
                                    />
                                </div>

                                <span className="result-count">
                                    {filteredInfrastructure.length} ativos
                                </span>
                            </div>

                            {loadingInfrastructure ? (
                                <div className="loading-state">
                                    <LoaderCircle className="spinner" size={24} />
                                    Carregando infraestrutura...
                                </div>
                            ) : (
                                <InfrastructureTable
                                    items={filteredInfrastructure}
                                />
                            )}
                        </section>
                    )}

                    <footer className="main-footer">
                        <span>
                            <ShieldCheck size={14} />
                            SENTINELNET SECURITY PLATFORM
                        </span>

                        <span>
                            {overview
                                ? `Atualizado em ${formatDate(overview.generatedAt)}`
                                : "Aguardando dados da API"}
                        </span>
                    </footer>
                </main>
            </div>
        </div>
    );
}

function InfrastructureTable({
    items
}: {
    items: Infrastructure[];
}) {
    if (!items.length) {
        return <EmptyState message="Nenhum ativo encontrado." />;
    }

    return (
        <div className="table-wrapper">
            <table>
                <thead>
                    <tr>
                        <th>Ativo</th>
                        <th>Tipo</th>
                        <th>Risco</th>
                        <th>Primeira observação</th>
                        <th>Última observação</th>
                    </tr>
                </thead>

                <tbody>
                    {items.map((item) => (
                        <tr key={item._id}>
                            <td>
                                <div className="asset-name">
                                    <span className="asset-icon">
                                        {item.type === "DOMAIN"
                                            ? <Globe2 size={16} />
                                            : <Server size={16} />}
                                    </span>

                                    <strong>{item.value}</strong>
                                </div>
                            </td>

                            <td>
                                <span className="type-label">{item.type}</span>
                            </td>

                            <td>
                                <span className="risk-score">
                                    <i
                                        style={{
                                            background:
                                                item.riskScore >= 80
                                                    ? riskColors.CRITICAL
                                                    : item.riskScore >= 60
                                                        ? riskColors.HIGH
                                                        : item.riskScore >= 30
                                                            ? riskColors.MEDIUM
                                                            : riskColors.LOW
                                        }}
                                    />
                                    {item.riskScore ?? 0}/100
                                </span>
                            </td>

                            <td>{formatDate(item.firstSeen)}</td>
                            <td>{formatDate(item.lastSeen)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}