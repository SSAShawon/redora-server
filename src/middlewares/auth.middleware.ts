
import type { RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../config/auth.js";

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

    // Store authenticated user information for later middleware/controllers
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

// Prevent blocked users from performing protected actions
export const requireActiveUser: RequestHandler = (
  _req,
  res,
  next
) => {
  const user = res.locals.user;

  if (!user) {
    res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
    return;
  }

  if (user.status === "blocked") {
    res.status(403).json({
      success: false,
      message: "Your account is blocked. Please contact REDORA support.",
    });
    return;
  }

  next();
};
