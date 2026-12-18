
import { Router } from "express";
import {
  requireAuth,
  requireActiveUser,
} from "../../middlewares/auth.middleware.js";
import {
  getMyProfile,
  updateMyProfile,
} from "./profile.controller.js";

const router = Router();

// All profile routes require an authenticated active user.
router.use(requireAuth, requireActiveUser);

// Get logged-in user's profile
router.get("/", getMyProfile);

// Update logged-in user's profile
router.patch("/", updateMyProfile);

export default router;
