import { Router } from "express";

import riskRoutes from "./risk.routes.js";

import healthRoutes from "./health.routes.js";

import infrastructureRoutes from "./infrastructure.routes.js";

import relationshipRoutes from "./relationship.routes.js";

import dashboardRoutes from "./dashboard.routes.js";

import blockingRoutes from "./blocking.routes.js";

const router = Router();

router.use("/health", healthRoutes);

router.use("/infrastructure", infrastructureRoutes);

router.use("/relationships", relationshipRoutes);

router.use("/risk", riskRoutes);

router.use("/dashboard", dashboardRoutes);

router.use("/blocking", blockingRoutes);

export default router;
