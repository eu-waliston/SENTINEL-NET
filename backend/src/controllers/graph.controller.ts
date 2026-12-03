import type { Request, Response, NextFunction } from "express";
import mongoose from "mongoose";

import { buildInfrastructureGraph } from "../services/graph.service.js";

export async function getInfrastructureGraph(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const nodeId =
      typeof req.query.nodeId === "string" ? req.query.nodeId : undefined;

    const depth = Number(req.query.depth ?? 2);
    const limit = Number(req.query.limit ?? 100);

    if (nodeId && !mongoose.Types.ObjectId.isValid(nodeId)) {
      res.status(400).json({
        success: false,
        message: "Invalid infraestructure ID",
      });
      return;
    }

    if (
      !Number.isInteger(depth) ||
      depth < 1 ||
      depth > 5 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 500
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid Depth or limit. Depth: 1-5, limit: 1-500",
      });
      return;
    }

    const graph = await buildInfrastructureGraph({
      nodeId,
      depth,
      limit,
    });

    res.status(200).json({
      success: true,
      data: graph,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "Infrastructure node not found"
    ) {
      res.status(404).json({
        success: false,
        message: error.message,
      });
      return;
    }
    next(error);
  }
}
