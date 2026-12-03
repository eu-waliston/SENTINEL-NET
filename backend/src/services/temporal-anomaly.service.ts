import { InfrastructureObservation } from "../models/infrastructure-observation.model.js";
import { recordInfrastructureChange } from "./infrastructure-change.service.js";

const MIN_HISTORICAL_INTERVALS = 4;
const OBSERVATION_HISTORY_LIMIT = 6;

const BURST_THRESHOLD = 0.25;
const SILENCE_THRESHOLD = 4;

type TemporalAnomalyType = "ACTIVITY_BURST" | "UNUSUAL_SILENCE";

function median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);

    if (sorted.length % 2 === 0) {
        return (sorted[middle - 1] + sorted[middle]) / 2;
    }

    return sorted[middle];
}

function getIntervals(observations: { observedAt: Date }[]): number[] {
    const intervals: number[] = [];

    for (let index = 1; index < observations.length; index++) {
        const previous = new Date(observations[index - 1].observedAt).getTime();
        const current = new Date(observations[index].observedAt).getTime();

        const interval = current - previous;

        if (interval > 0) {
            intervals.push(interval);
        }
    }

    return intervals;
}

function formatDuration(milliseconds: number): string {
    const minutes = Math.round(milliseconds / 60_000);

    if (minutes < 60) {
        return `${minutes} minuto(s)`;
    }

    const hours = Math.round(minutes / 60);

    if (hours < 24) {
        return `${hours} hora(s)`;
    }

    return `${(hours / 24).toFixed(1)} dia(s)`;
}

async function registerTemporalAnomaly(
    infrastructureId: string,
    type: TemporalAnomalyType,
    currentInterval: number,
    expectedInterval: number,
    observedAt: Date
) {
    const isBurst = type === "ACTIVITY_BURST";

    return recordInfrastructureChange({
        infrastructureId,
        category: isBurst
            ? "TEMPORAL_ACTIVITY_BURST"
            : "TEMPORAL_UNUSUAL_SILENCE",
        title: isBurst
            ? "Unusual infrastructure activity burst"
            : "Unusual infrastructure inactivity",
        description: isBurst
            ? `The infrastructure was observed after ${formatDuration(currentInterval)}, significantly faster than its historical interval of ${formatDuration(expectedInterval)}.`
            : `The infrastructure was observed after ${formatDuration(currentInterval)}, significantly slower than its historical interval of ${formatDuration(expectedInterval)}.`,
        added: [{
            type: "TEMPORAL",
            value: type
        }],
        observedAt
    });
}

export async function detectTemporalAnomalies(
    infrastructureId: string
) {
    const observations = await InfrastructureObservation.find({
        infrastructureId
    })
        .sort({ observedAt: -1 })
        .limit(OBSERVATION_HISTORY_LIMIT)
        .select({ observedAt: 1 })
        .lean();

    if (observations.length < MIN_HISTORICAL_INTERVALS + 2) {
        return {
            detected: false,
            reason: "INSUFFICIENT_HISTORY"
        };
    }

    const chronological = observations.reverse();
    const intervals = getIntervals(chronological);

    if (intervals.length < MIN_HISTORICAL_INTERVALS + 1) {
        return {
            detected: false,
            reason: "INSUFFICIENT_INTERVALS"
        };
    }

    // O último intervalo representa o comportamento mais recente.
    const currentInterval = intervals[intervals.length - 1];

    // Os intervalos anteriores formam a referência histórica.
    const historicalIntervals = intervals.slice(0, -1);
    const expectedInterval = median(historicalIntervals);

    if (expectedInterval <= 0) {
        return {
            detected: false,
            reason: "INVALID_BASELINE"
        };
    }

    let anomalyType: TemporalAnomalyType | null = null;

    if (currentInterval < expectedInterval * BURST_THRESHOLD) {
        anomalyType = "ACTIVITY_BURST";
    } else if (currentInterval > expectedInterval * SILENCE_THRESHOLD) {
        anomalyType = "UNUSUAL_SILENCE";
    }

    if (!anomalyType) {
        return {
            detected: false,
            reason: "NORMAL_ACTIVITY",
            currentInterval,
            expectedInterval
        };
    }

    const observedAt = new Date(
        chronological[chronological.length - 1].observedAt
    );

    const anomaly = await registerTemporalAnomaly(
        infrastructureId,
        anomalyType,
        currentInterval,
        expectedInterval,
        observedAt
    );

    return {
        detected: true,
        type: anomalyType,
        currentInterval,
        expectedInterval,
        anomaly
    };
}