
import { Router } from "express";
import { analyzeRisk } from "../controllers/risk.controller.js";

const router = Router();

router.post(
  "/analyze/:id",
  analyzeRisk
);

export default router;
