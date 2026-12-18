
import express from "express";
import cors from "cors";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./config/auth.js";
import donationRoutes from "./modules/donations/donation.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";

const app = express();

// CORS Configuration
app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:3000",
    credentials: true,
  })
);

// Better Auth Handler
// Must be before express.json()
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
export default app;
