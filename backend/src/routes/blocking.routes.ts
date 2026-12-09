import { Router } from "express";
import { blockingAdminMiddleware } from "../middleware/blocking-admin.middleware";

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
  unblockBlockingRequest,
} from "../controllers/blocking.controller.js";


import {
  cloudflareStatus,
  setupCloudflare,
  syncCloudflare,
} from "../controllers/blocking-provider.controller";

const router = Router();

// Blocking rules
router.get("/rules", getBlockingRules);
router.post("/rules", createBlockingRequest);

router.patch("/rules/:id/approve", approveBlockingRequest);
router.patch("/rules/:id/reject", rejectBlockingRequest);

router.post("/rules/:id/simulate", simulateBlockingRequest);

router.post(
  "/rules/:id/unblock",
  blockingAdminMiddleware,
  unblockBlockingRequest,
);

// Allowlist
router.get("/allowlist", getBlockingAllowlist);
router.post("/allowlist", createBlockingAllowlistEntry);
router.delete("/allowlist/:id", deleteBlockingAllowlistEntry);

// Audit
router.get("/audit", getBlockingAudit);

router.use("/providers", blockingAdminMiddleware);

router.get("/providers/cloudflare/status", cloudflareStatus);

router.post("/providers/cloudflare/setup", setupCloudflare);

router.post("/providers/cloudflare/sync", syncCloudflare);

export default router;
