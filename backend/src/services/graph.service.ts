
import { Infrastructure } from "../models/infrastructure.model.js";
import { Relationship } from "../models/relationship.model.js";

interface GraphOptions {
  nodeId?: string;
  depth?: number;
  limit?: number;
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: string;
  confidence: number;
  firstSeen: Date;
  lastSeen: Date;
  metadata: Record<string, unknown>;
}

export async function buildInfrastructureGraph({
  nodeId,
  depth = 2,
  limit = 100
}: GraphOptions = {}) {
  const maxDepth = Math.min(Math.max(depth, 1), 5);
  const maxNodes = Math.min(Math.max(limit, 1), 500);

  const nodeIds = new Set<string>();
  const edges = new Map<string, GraphEdge>();

  let frontier = new Set<string>();

  if (nodeId) {
    const exists = await Infrastructure.exists({ _id: nodeId });

    if (!exists) {
      throw new Error("Infrastructure node not found");
    }

    nodeIds.add(nodeId);
    frontier.add(nodeId);
  }

  const levels = nodeId ? maxDepth : 1;

  for (let level = 0; level < levels; level++) {
    const filter = nodeId
      ? {
          $or: [
            { source: { $in: [...frontier] } },
            { target: { $in: [...frontier] } }
          ]
        }
      : {};

    const relationships = await Relationship.find(filter)
      .sort({ confidence: -1, lastSeen: -1 })
      .limit(maxNodes * 2);

    const nextFrontier = new Set<string>();

    for (const relationship of relationships) {
      const source = relationship.source.toString();
      const target = relationship.target.toString();

      const newNodes = [
        source,
        target
      ].filter(id => !nodeIds.has(id));

      const uniqueNewNodes = [...new Set(newNodes)];

      if (nodeIds.size + uniqueNewNodes.length > maxNodes) {
        continue;
      }

      uniqueNewNodes.forEach(id => nodeIds.add(id));

      const edgeId = relationship._id.toString();

      edges.set(edgeId, {
        id: edgeId,
        source,
        target,
        type: relationship.type,
        confidence: relationship.confidence,
        firstSeen: relationship.firstSeen,
        lastSeen: relationship.lastSeen,
        metadata: relationship.metadata
      });

      if (nodeId) {
        for (const id of uniqueNewNodes) {
          nextFrontier.add(id);
        }
      }
    }

    frontier = nextFrontier;

    if (!nodeId || frontier.size === 0) {
      break;
    }
  }

  const nodes = await Infrastructure.find({
    _id: { $in: [...nodeIds] }
  }).select(
    "_id type value riskScore tags firstSeen lastSeen"
  );

  return {
    nodes: nodes.map(node => ({
      id: node._id.toString(),
      type: node.type,
      value: node.value,
      riskScore: node.riskScore,
      tags: node.tags,
      firstSeen: node.firstSeen,
      lastSeen: node.lastSeen
    })),

    edges: [...edges.values()],

    metadata: {
      nodeCount: nodes.length,
      edgeCount: edges.size,
      depth: nodeId ? maxDepth : 1,
      generatedAt: new Date()
    }
  };
}
