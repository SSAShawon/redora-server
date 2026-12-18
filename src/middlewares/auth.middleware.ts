
import type { RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { ObjectId } from "mongodb";
import { auth } from "../config/auth.js";
import { authDatabase } from "../config/mongodb.js";

// Verify whether the user is authenticated
export const requireAuth: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session) {
      res.status(401).json({
        success: false,
        message: "Please log in to continue.",
      });
      return;
    }

    // Store authenticated user information
    res.locals.user = session.user;

    next();
  } catch (error) {
    console.error("Authentication error:", error);

    res.status(500).json({
      success: false,
      message: "Authentication verification failed.",
    });
  }
};

// Verify the latest user status directly from MongoDB
export const requireActiveUser: RequestHandler = async (
  _req,
  res,
  next
) => {
  try {
    const user = res.locals.user;

    if (!user) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    if (!ObjectId.isValid(user.id) || user.id.length !== 24) {
      res.status(401).json({
        success: false,
        message: "Invalid user session.",
      });
      return;
    }

    // Get the latest user information from MongoDB
    const latestUser = await authDatabase
      .collection("user")
      .findOne(
        { _id: new ObjectId(user.id) },
        {
          projection: {
            role: 1,
            status: 1,
          },
        }
      );

    if (!latestUser) {
      res.status(401).json({
        success: false,
        message: "User account not found.",
      });
      return;
    }

    if (latestUser.status === "blocked") {
      res.status(403).json({
        success: false,
        message:
          "Your account is blocked. Please contact REDORA support.",
      });
      return;
    }

    // Keep the latest role and status for subsequent middleware
    res.locals.user = {
      ...user,
      role: latestUser.role,
      status: latestUser.status,
    };

    next();
  } catch (error) {
    console.error("Active user verification error:", error);

    res.status(500).json({
      success: false,
      message: "Account verification failed.",
    });
  }
};
