import { createHash } from "node:crypto";
import { Anomaly } from "../models/anomaly.model.js";

interface InfrastructureChangeInput {
    infrastructureId: string;
    category: string;
    title: string;
    description: string;
    added?: { type: string; value: string }[];
    removed?: { type: string; value: string }[];
    observedAt: Date;
}

function isDuplicateKeyError(error: unknown): boolean {
    return (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000
    );
}

export async function recordInfrastructureChange({
    infrastructureId,
    category,
    title,
    description,
    added = [],
    removed = [],
    observedAt
}: InfrastructureChangeInput) {
    if (added.length === 0 && removed.length === 0) {
        return null;
    }

    const changes = { added, removed };

    const fingerprint = createHash("sha256")
        .update(JSON.stringify({
            infrastructureId,
            category,
            changes
        }))
        .digest("hex");

    const filter = {
        infrastructureId,
        fingerprint
    };

    const existing = await Anomaly.findOne(filter);

    // Atualiza uma anomalia que já existe.
    if (existing) {
        return Anomaly.findByIdAndUpdate(
            existing._id,
            {
                $set: {
                    lastDetectedAt: observedAt
                },
                $inc: {
                    occurrences: 1
                }
            },
            { new: true }
        );
    }

    // Cria uma nova ocorrência sem operadores conflitantes.
    try {
        return await Anomaly.create({
            infrastructureId,
            category,
            title,
            description,
            fingerprint,
            changes,
            status: "OPEN",
            firstDetectedAt: observedAt,
            lastDetectedAt: observedAt,
            occurrences: 1
        });
    } catch (error) {
        // Protege contra duas requisições simultâneas.
        if (!isDuplicateKeyError(error)) {
            throw error;
        }

        return Anomaly.findOneAndUpdate(
            filter,
            {
                $set: {
                    lastDetectedAt: observedAt
                },
                $inc: {
                    occurrences: 1
                }
            },
            { new: true }
        );
    }
}