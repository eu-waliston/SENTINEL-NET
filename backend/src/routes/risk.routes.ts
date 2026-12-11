
import { Router } from "express";
import {
  analyzeRisk,
  getRiskExplanation,
  getRiskPriorities,
  getAnalystAssistantBrief
} from "../controllers/risk.controller.js";

const router = Router();

router.post(
  "/analyze/:id",
  analyzeRisk
);

router.get(
  "/priorities",
  getRiskPriorities
);

router.get(
  "/:id/assistant",
  getAnalystAssistantBrief
);

router.get(
  "/:id/explanation",
  getRiskExplanation
);

export default router;
