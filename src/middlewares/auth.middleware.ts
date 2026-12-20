
import type { RequestHandler } from "express";
import { ObjectId } from "mongodb";
import { auth } from "../config/auth.js";
import { authDatabase } from "../config/mongodb.js";

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function getBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader) return null;

  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  return match ? match[1] : null;
}

// Verify the JWT access token sent in the Authorization header.
export const requireAuth: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const token = getBearerToken(req.headers.authorization);

    if (!token) {
      res.setHeader("WWW-Authenticate", 'Bearer realm="REDORA"');
      res.status(401).json({
        success: false,
        message: "Unauthorized. Please log in to continue.",
      });
      return;
    }

    // Verifies the signature with the JWKS key, plus issuer, audience and exp.
    const { payload } = await auth.api.verifyJWT({
      body: { token },
    });

    if (!payload) {
      res.setHeader("WWW-Authenticate", 'Bearer realm="REDORA", error="invalid_token"');
      res.status(401).json({
        success: false,
        message: "Invalid or expired access token. Please log in again.",
      });
      return;
    }

    const userId =
      typeof payload.sub === "string"
        ? payload.sub
        : asString(payload.id);

    if (!userId) {
      res.setHeader("WWW-Authenticate", 'Bearer realm="REDORA", error="invalid_token"');
      res.status(401).json({
        success: false,
        message: "Invalid access token payload.",
      });
      return;
    }

    // Only trust identity claims carried inside the verified JWT. The latest
    // role/status are re-checked against MongoDB by requireActiveUser.
    res.locals.user = {
      id: userId,
      name: asString(payload.name),
      email: asString(payload.email),
      image: asString(payload.image),
      role: asString(payload.role, "donor"),
      status: asString(payload.status, "active"),
      bloodGroup: asString(payload.bloodGroup),
      district: asString(payload.district),
      upazila: asString(payload.upazila),
      emailVerified:
        typeof payload.emailVerified === "boolean"
          ? payload.emailVerified
          : false,
      createdAt: payload.createdAt,
      updatedAt: payload.updatedAt,
    };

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
