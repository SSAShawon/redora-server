
import type { RequestHandler } from "express";
import { ObjectId, type Document, type Filter } from "mongodb";
import { authDatabase } from "../../config/mongodb.js";

type AdminUserRole = "donor" | "volunteer" | "admin";
type AdminUserStatus = "active" | "blocked";

const usersCollection = authDatabase.collection("user");

function getUserIdFilter(id: string): Filter<Document> | null {
  if (!id.trim() || !ObjectId.isValid(id) || id.length !== 24) {
    return null;
  }

  return { _id: new ObjectId(id) };
}

// GET /api/admin/users
export const getAllUsers: RequestHandler = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));

    const search = String(req.query.search || "").trim();
    const role = String(req.query.role || "").trim();
    const status = String(req.query.status || "").trim();

    const filter: Filter<Document> = {};

    if (role && ["donor", "volunteer", "admin"].includes(role)) {
      filter.role = role;
    }

    if (status && ["active", "blocked"].includes(status)) {
      filter.status = status;
    }

    if (search) {
      const regex = new RegExp(
        search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );

      filter.$or = [
        { name: regex },
        { email: regex },
        { district: regex },
        { bloodGroup: regex },
      ];
    }

    const [users, total] = await Promise.all([
      usersCollection
        .find(filter, {
          projection: {
            name: 1,
            email: 1,
            image: 1,
            role: 1,
            status: 1,
            bloodGroup: 1,
            district: 1,
            upazila: 1,
            createdAt: 1,
          },
        })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),

      usersCollection.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      message: "Users retrieved successfully.",
      data: users.map((user) => ({
        id: String(user._id ?? user.id),
        name: user.name || "Unknown User",
        email: user.email || "",
        image: user.image || "",
        role: user.role || "donor",
        status: user.status || "active",
        bloodGroup: user.bloodGroup || "",
        district: user.district || "",
        upazila: user.upazila || "",
        createdAt: user.createdAt || null,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Get all users error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve users.",
    });
  }
};

// PATCH /api/admin/users/:id/status
export const updateUserStatus: RequestHandler = async (req, res) => {
  try {
    const id = String(req.params.id);
    const currentUser = res.locals.user;
    const { status } = req.body as { status?: AdminUserStatus };

    if (!["active", "blocked"].includes(status || "")) {
      res.status(400).json({
        success: false,
        message: "Status must be active or blocked.",
      });
      return;
    }

    if (id === currentUser.id) {
      res.status(400).json({
        success: false,
        message: "You cannot change your own account status.",
      });
      return;
    }

    const idFilter = getUserIdFilter(id);

    if (!idFilter) {
      res.status(400).json({
        success: false,
        message: "Invalid user ID.",
      });
      return;
    }

    const result = await usersCollection.updateOne(idFilter, {
      $set: { status },
    });

    if (result.matchedCount === 0) {
      res.status(404).json({
        success: false,
        message: "User not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: `User ${status === "blocked" ? "blocked" : "unblocked"} successfully.`,
      data: { id, status },
    });
  } catch (error) {
    console.error("Update user status error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update user status.",
    });
  }
};

// PATCH /api/admin/users/:id/role
export const updateUserRole: RequestHandler = async (req, res) => {
  try {
    const id = String(req.params.id);
    const currentUser = res.locals.user;
    const { role } = req.body as { role?: AdminUserRole };

    if (!["donor", "volunteer", "admin"].includes(role || "")) {
      res.status(400).json({
        success: false,
        message: "Invalid user role.",
      });
      return;
    }

    if (id === currentUser.id) {
      res.status(400).json({
        success: false,
        message: "You cannot change your own role.",
      });
      return;
    }

    const idFilter = getUserIdFilter(id);

    if (!idFilter) {
      res.status(400).json({
        success: false,
        message: "Invalid user ID.",
      });
      return;
    }

    const targetUser = await usersCollection.findOne(idFilter, {
      projection: { role: 1 },
    });

    if (!targetUser) {
      res.status(404).json({
        success: false,
        message: "User not found.",
      });
      return;
    }

    const currentRole = targetUser.role || "donor";

    const allowedPromotion =
      (currentRole === "donor" &&
        (role === "volunteer" || role === "admin")) ||
      (currentRole === "volunteer" && role === "admin");

    if (!allowedPromotion) {
      res.status(403).json({
        success: false,
        message:
          currentRole === "admin"
            ? "Admin role cannot be changed."
            : "This role promotion is not allowed.",
      });
      return;
    }

    const result = await usersCollection.updateOne(
      {
        ...idFilter,
        role: currentRole,
      },
      {
        $set: { role },
      }
    );

    if (result.matchedCount === 0) {
      res.status(409).json({
        success: false,
        message: "User role changed concurrently. Refresh and try again.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: `User role updated to ${role} successfully.`,
      data: { id, role },
    });
  } catch (error) {
    console.error("Update user role error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update user role.",
    });
  }
};
