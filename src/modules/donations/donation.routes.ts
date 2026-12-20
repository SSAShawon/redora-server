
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

// Donor & Volunteer: Get own donation requests
router.get(
  "/my-requests",
  requireAuth,
  requireActiveUser,
  authorizeRoles("donor", "volunteer"),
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

// Donor & Volunteer: Create donation request
router.post(
  "/",
  requireAuth,
  requireActiveUser,
  authorizeRoles("donor", "volunteer"),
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

// Donor & Volunteer: Update accepted donation status (requester or assigned donor)
router.patch(
  "/:id/status",
  requireAuth,
  requireActiveUser,
  authorizeRoles("donor", "volunteer"),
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

// Donor & Volunteer: Update own donation request
router.patch(
  "/:id",
  requireAuth,
  requireActiveUser,
  authorizeRoles("donor", "volunteer"),
  updateMyDonationRequest
);

// Donor & Volunteer: Delete own donation request
router.delete(
  "/:id",
  requireAuth,
  requireActiveUser,
  authorizeRoles("donor", "volunteer"),
  deleteMyDonationRequest
);

export default router;
