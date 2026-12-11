import { Infrastructure } from "../models/infrastructure.model.js";
import { Relationship } from "../models/relationship.model.js";
import type { GraphFeatureSnapshot } from "../risk/risk.types.js";

const MAX_DIRECT_EDGES = 500;
const MAX_EGO_EDGES = 2500;

export interface GraphEdgeInput {
  id?: string;
  source: string;
  target: string;
  type: string;
  confidence: number;
}

function unorderedPairKey(source: string, target: string): string {
  return source < target
    ? `${source}|${target}`
    : `${target}|${source}`;
}

export function calculateGraphFeatures(
  rootId: string,
  inputEdges: GraphEdgeInput[]
): GraphFeatureSnapshot {
  const uniqueEdges = new Map<string, GraphEdgeInput>();

  for (const edge of inputEdges) {
    if (
      !edge.source ||
      !edge.target ||
      edge.source === edge.target ||
      !edge.type ||
      !Number.isFinite(edge.confidence) ||
      edge.confidence < 0 ||
      edge.confidence > 1
    ) {
      continue;
    }

    const identity = edge.id ??
      `${unorderedPairKey(edge.source, edge.target)}|${edge.type}`;

    if (!uniqueEdges.has(identity)) {
      uniqueEdges.set(identity, edge);
    }
  }

  const edges = [...uniqueEdges.values()];
  const nodes = new Set<string>([rootId]);
  const adjacency = new Map<string, Set<string>>();
  const relationshipTypes = new Set<string>();
  const pairKeys = new Set<string>();

  const addNeighbor = (source: string, target: string) => {
    if (!adjacency.has(source)) adjacency.set(source, new Set());
    adjacency.get(source)!.add(target);
  };

  for (const edge of edges) {
    nodes.add(edge.source);
    nodes.add(edge.target);
    addNeighbor(edge.source, edge.target);
    addNeighbor(edge.target, edge.source);
    relationshipTypes.add(edge.type);
    pairKeys.add(unorderedPairKey(edge.source, edge.target));
  }

  const firstHop = adjacency.get(rootId) ?? new Set<string>();
  const secondHop = new Set<string>();

  for (const neighborId of firstHop) {
    for (const candidateId of adjacency.get(neighborId) ?? []) {
      if (candidateId !== rootId && !firstHop.has(candidateId)) {
        secondHop.add(candidateId);
      }
    }
  }

  const neighborDegrees = [...firstHop].map(
    (neighborId) => adjacency.get(neighborId)?.size ?? 0
  );

  const meanNeighborDegree = neighborDegrees.length
    ? neighborDegrees.reduce((sum, degree) => sum + degree, 0) /
      neighborDegrees.length
    : 0;

  let connectedNeighborPairs = 0;
  const neighborIds = [...firstHop];

  for (let i = 0; i < neighborIds.length; i++) {
    for (let j = i + 1; j < neighborIds.length; j++) {
      if (adjacency.get(neighborIds[i])?.has(neighborIds[j])) {
        connectedNeighborPairs++;
      }
    }
  }

  const possibleNeighborPairs =
    (firstHop.size * (firstHop.size - 1)) / 2;

  const localClusteringCoefficient = possibleNeighborPairs > 0
    ? connectedNeighborPairs / possibleNeighborPairs
    : 0;

  const possibleGraphPairs = (nodes.size * (nodes.size - 1)) / 2;
  const graphDensity = possibleGraphPairs > 0
    ? pairKeys.size / possibleGraphPairs
    : 0;

  const meanEdgeConfidence = edges.length
    ? edges.reduce((sum, edge) => sum + edge.confidence, 0) / edges.length
    : 0;

  return {
    node_count: nodes.size,
    edge_count: edges.length,
    root_degree: firstHop.size,
    mean_neighbor_degree: Number(meanNeighborDegree.toFixed(6)),
    max_neighbor_degree: neighborDegrees.length
      ? Math.max(...neighborDegrees)
      : 0,
    relationship_type_diversity: relationshipTypes.size,
    mean_edge_confidence: Number(meanEdgeConfidence.toFixed(6)),
    graph_density: Number(graphDensity.toFixed(6)),
    local_clustering_coefficient: Number(
      localClusteringCoefficient.toFixed(6)
    ),
    two_hop_reach: secondHop.size
  };
}

/**
 * Builds a bounded two-hop ego graph around one infrastructure node.
 * Graph features are structural only: no labels, risk scores or threat tags
 * are fed into the graph model, avoiding direct target leakage.
 */
export async function extractGraphFeatures(
  infrastructureId: string
): Promise<GraphFeatureSnapshot> {
  const infrastructure = await Infrastructure.findById(infrastructureId)
    .select("_id")
    .lean();

  if (!infrastructure) {
    throw new Error("Infrastructure not found");
  }

  const rootId = infrastructure._id.toString();

  const directEdges = await Relationship.find({
    $or: [
      { source: infrastructure._id },
      { target: infrastructure._id }
    ]
  })
    .select("_id source target type confidence")
    .sort({ confidence: -1, lastSeen: -1 })
    .limit(MAX_DIRECT_EDGES)
    .lean();

  const directNeighborIds = new Set<string>();

  for (const edge of directEdges) {
    const source = edge.source.toString();
    const target = edge.target.toString();
    directNeighborIds.add(source === rootId ? target : source);
  }

  if (directNeighborIds.size === 0) {
    return calculateGraphFeatures(rootId, []);
  }

  const egoEdges = await Relationship.find({
    $or: [
      { source: { $in: [...directNeighborIds] } },
      { target: { $in: [...directNeighborIds] } }
    ]
  })
    .select("_id source target type confidence")
    .sort({ confidence: -1, lastSeen: -1 })
    .limit(MAX_EGO_EDGES)
    .lean();

  const edgeMap = new Map<string, GraphEdgeInput>();

  for (const edge of [...directEdges, ...egoEdges]) {
    const id = edge._id.toString();

    if (!edgeMap.has(id)) {
      edgeMap.set(id, {
        id,
        source: edge.source.toString(),
        target: edge.target.toString(),
        type: edge.type,
        confidence: edge.confidence
      });
    }
  }

  return calculateGraphFeatures(rootId, [...edgeMap.values()]);
}
