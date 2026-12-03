
import { Router } from "express";

import {
  createRelationship,
  getRelationships
} from "../controllers/relationship.controller.js";

import {
  getInfrastructureGraph
} from "../controllers/graph.controller.js";

const router = Router();

router.get("/graph", getInfrastructureGraph);
router.post("/", createRelationship);
router.get("/:id", getRelationships);

export default router;
