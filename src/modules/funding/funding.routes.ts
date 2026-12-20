import { Router } from "express";
import {
  requireActiveUser,
  requireAuth,
} from "../../middlewares/auth.middleware.js";
import {
  createFundingContribution,
  getFundingStats,
} from "./funding.controller.js";

const router = Router();

// Public: Live funding statistics and recent contributions
router.get("/stats", getFundingStats);

// Authenticated active user: Record a contribution
router.post("/", requireAuth, requireActiveUser, createFundingContribution);

export default router;
