import { Router } from "express";

import {
    dashboardOverview,
    dashboardAlerts,
    readDashboardAlert,
    resolveDashboardAlert
} from "../controllers/dashboard.controller.js";

const router = Router();

router.get("/overview", dashboardOverview);

router.get("/alerts", dashboardAlerts);

router.patch("/alerts/:id/read", readDashboardAlert);

router.patch("/alerts/:id/resolve", resolveDashboardAlert);

export default router;