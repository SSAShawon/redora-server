
import { Router } from "express";
import {
  requireActiveUser,
  requireAuth,
} from "../../middlewares/auth.middleware.js";
import { authorizeRoles } from "../../middlewares/role.middleware.js";
import { getAdminDashboardStats } from "./admin.controller.js";
import {
  getAllUsers,
  updateUserRole,
  updateUserStatus,
} from "./admin-users.controller.js";

const router = Router();

const adminOnly = [
  requireAuth,
  requireActiveUser,
  authorizeRoles("admin"),
];

// Volunteers share the same dashboard home as admins.
const adminOrVolunteer = [
  requireAuth,
  requireActiveUser,
  authorizeRoles("admin", "volunteer"),
];

// Dashboard statistics
router.get(
  "/dashboard-stats",
  ...adminOrVolunteer,
  getAdminDashboardStats
);

// User management
router.get("/users", ...adminOnly, getAllUsers);

router.patch(
  "/users/:id/status",
  ...adminOnly,
  updateUserStatus
);

router.patch(
  "/users/:id/role",
  ...adminOnly,
  updateUserRole
);

export default router;
