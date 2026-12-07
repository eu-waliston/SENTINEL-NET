import { Router } from "express";

import {
  createBlockingRequest,
  approveBlockingRequest,
  rejectBlockingRequest,
  simulateBlockingRequest,
  getBlockingRules,
  getBlockingAllowlist,
  createBlockingAllowlistEntry,
  deleteBlockingAllowlistEntry,
  getBlockingAudit,
} from "../controllers/blocking.controller.js";

const router = Router();

// Blocking rules
router.get("/rules", getBlockingRules);
router.post("/rules", createBlockingRequest);

router.patch("/rules/:id/approve", approveBlockingRequest);
router.patch("/rules/:id/reject", rejectBlockingRequest);

router.post("/rules/:id/simulate", simulateBlockingRequest);

// Allowlist
router.get("/allowlist", getBlockingAllowlist);
router.post("/allowlist", createBlockingAllowlistEntry);
router.delete("/allowlist/:id", deleteBlockingAllowlistEntry);

// Audit
router.get("/audit", getBlockingAudit);

export default router;
