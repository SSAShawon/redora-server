import type { RequestHandler } from "express";

export type UserRole = "admin" | "donor" | "volunteer";

export const authorizeRoles = (...allowedRoles: UserRole[]): RequestHandler => {
  return (_req, res, next) => {
    const user = res.locals.user;

    if (!user) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const userRole = user.role as UserRole;

    const validRoles: UserRole[] = ["admin", "donor", "volunteer"];

    if (!validRoles.includes(userRole)) {
      res.status(403).json({
        success: false,
        message: "Invalid user role.",
      });
      return;
    }

    if (!allowedRoles.includes(userRole)) {
      res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action.",
      });
      return;
    }

    next();
  };
};
