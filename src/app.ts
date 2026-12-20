
import express from "express";
import cors from "cors";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./config/auth.js";
import connectDatabase from "./config/database.js";
import { connectMongoClient } from "./config/mongodb.js";
import donationRoutes from "./modules/donations/donation.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";
import profileRoutes from "./modules/profile/profile.routes.js";
import donorRoutes from "./modules/donors/donor.routes.js";

const app = express();

// CORS Configuration
app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    credentials: true,
  })
);

// Database Connection Middleware
app.use(async (_req, res, next) => {
  try {
    await Promise.all([
      connectDatabase(),
      connectMongoClient(),
    ]);

    next();
  } catch (error) {
    console.error("Database connection failed:", error);

    res.status(503).json({
      success: false,
      message: "Database connection unavailable.",
    });
  }
});

// Better Auth Handler
app.all("/api/auth/*splat", toNodeHandler(auth));

// Body Parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health Check
app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to REDORA API!",
  });
});

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "REDORA Server is running.",
    timestamp: new Date().toISOString(),
  });
});

// Donation Routes
app.use("/api/donation-requests", donationRoutes);

// Admin Routes
app.use("/api/admin", adminRoutes);

// Profile Routes
app.use("/api/profile", profileRoutes);

// Public Donor Directory Routes
app.use("/api/donors", donorRoutes);



export default app;
