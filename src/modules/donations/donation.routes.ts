
import { Router } from "express";

import {
  requireAuth,
  requireActiveUser,
} from "../../middlewares/auth.middleware.js";

import { authorizeRoles } from "../../middlewares/role.middleware.js";

import {
  createDonationRequest,
  getPublicDonationRequests,
  getPublicDonationStats,
  getPublicDonationRequestById,
  getMyDonationRequests,
  getDonationRequestById,
  updateMyDonationRequest,
  deleteMyDonationRequest,
  acceptDonationRequest,
  updateAcceptedDonationStatus,
  getAllDonationRequests,
  adminUpdateDonationRequest,
  adminDeleteDonationRequest,
  volunteerUpdateDonationStatus,
} from "./donation.controller.js";

const router = Router();

// Public: Get pending donation requests
router.get("/", getPublicDonationRequests);

// Public: Get live donation statistics
router.get("/public-stats", getPublicDonationStats);

// Public: Get a single pending donation request (privacy-safe fields only)
router.get("/public/:id", getPublicDonationRequestById);

// Donor: Get own donation requests
router.get(
  "/my-requests",
  requireAuth,
  requireActiveUser,
  authorizeRoles("donor"),
  getMyDonationRequests
);

// Admin & Volunteer: Get all donation requests
router.get(
  "/all",
  requireAuth,
  requireActiveUser,
  authorizeRoles("admin", "volunteer"),
  getAllDonationRequests
);

// Donor: Create donation request
router.post(
  "/",
  requireAuth,
  requireActiveUser,
  authorizeRoles("donor"),
  createDonationRequest
);

// Donor: Accept donation request
router.patch(
  "/:id/accept",
  requireAuth,
  requireActiveUser,
  authorizeRoles("donor"),
  acceptDonationRequest
);

// Donor: Update accepted donation status
router.patch(
  "/:id/status",
  requireAuth,
  requireActiveUser,
  authorizeRoles("donor"),
  updateAcceptedDonationStatus
);

// Volunteer: Update donation request status
router.patch(
  "/volunteer/:id/status",
  requireAuth,
  requireActiveUser,
  authorizeRoles("volunteer"),
  volunteerUpdateDonationStatus
);

// Admin: Update any donation request
router.patch(
  "/admin/:id",
  requireAuth,
  requireActiveUser,
  authorizeRoles("admin"),
  adminUpdateDonationRequest
);

// Admin: Delete any donation request
router.delete(
  "/admin/:id",
  requireAuth,
  requireActiveUser,
  authorizeRoles("admin"),
  adminDeleteDonationRequest
);

// Authenticated: Get single donation request
router.get(
  "/:id",
  requireAuth,
  requireActiveUser,
  getDonationRequestById
);

// Donor: Update own donation request
router.patch(
  "/:id",
  requireAuth,
  requireActiveUser,
  authorizeRoles("donor"),
  updateMyDonationRequest
);

// Donor: Delete own donation request
router.delete(
  "/:id",
  requireAuth,
  requireActiveUser,
  authorizeRoles("donor"),
  deleteMyDonationRequest
);

export default router;
