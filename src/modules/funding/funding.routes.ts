import { Router } from "express";
import {
  requireActiveUser,
  requireAuth,
} from "../../middlewares/auth.middleware.js";
import {
  confirmFundingCheckout,
  createFundingCheckout,
  getFundingStats,
} from "./funding.controller.js";

const router = Router();

// Private: Live funding statistics and the full contributions ledger
router.get("/stats", requireAuth, requireActiveUser, getFundingStats);

// Authenticated active user: Start a Stripe Checkout payment
router.post(
  "/checkout",
  requireAuth,
  requireActiveUser,
  createFundingCheckout,
);

// Authenticated active user: Verify a paid Stripe session and record it
router.post(
  "/confirm",
  requireAuth,
  requireActiveUser,
  confirmFundingCheckout,
);

export default router;
