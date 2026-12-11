import { Router } from "express";

import {
  createBlockingRequest,
  approveBlockingRequest,
  rejectBlockingRequest,
  simulateBlockingRequest,
  unblockBlockingRequest,
  getBlockingRules,
  getBlockingAllowlist,
  createBlockingAllowlistEntry,
  deleteBlockingAllowlistEntry,
  getBlockingAudit,
  getBlockingAuditSummary,
  recoverUnblockingRequest,
  
} from "../controllers/blocking.controller.js";

import {
  cloudflareStatus,
  setupCloudflare,
  syncCloudflare,
  inspectCloudflareDrift,
  reconcileCloudflare,
  retryCloudflareProviderOperation,
  getRecoverableProviderOperations,
} from "../controllers/blocking-provider.controller.js";

import { blockingAdminMiddleware } from "../middleware/blocking-admin.middleware.js";

const router = Router();

// Todas as operações administrativas exigem autenticação.
router.use(blockingAdminMiddleware);

// Blocking rules
router.get("/rules", getBlockingRules);
router.post("/rules", createBlockingRequest);

router.patch("/rules/:id/approve", approveBlockingRequest);
router.patch("/rules/:id/reject", rejectBlockingRequest);

router.post("/rules/:id/simulate", simulateBlockingRequest);
router.post("/rules/:id/unblock", unblockBlockingRequest);

// Allowlist
router.get("/allowlist", getBlockingAllowlist);
router.post("/allowlist", createBlockingAllowlistEntry);
router.delete("/allowlist/:id", deleteBlockingAllowlistEntry);

// Audit
router.get("/audit/summary", getBlockingAuditSummary);
router.get("/audit", getBlockingAudit);

// Providers
router.get("/providers/cloudflare/status", cloudflareStatus);
router.post("/providers/cloudflare/setup", setupCloudflare);
router.post("/providers/cloudflare/sync", syncCloudflare);

// Provider state reconciliation
router.get("/providers/cloudflare/drift", inspectCloudflareDrift);

router.post("/providers/cloudflare/reconcile", reconcileCloudflare);

// Compatibilidade com a rota anterior.
router.post("/providers/cloudflare/sync", syncCloudflare);

router.post("/rules/:id/recover-unblock", recoverUnblockingRequest);

// Durable provider operation recovery
router.get(
  "/providers/cloudflare/operations/recoverable",
  getRecoverableProviderOperations,
);

router.post(
  "/providers/cloudflare/operations/:id/retry",
  retryCloudflareProviderOperation,
);

export default router;
