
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
import contactRoutes from "./modules/contact/contact.routes.js";
import fundingRoutes from "./modules/funding/funding.routes.js";
import uploadRoutes from "./modules/upload/upload.routes.js";
import chatbotRoutes from "./modules/chatbot/chatbot.routes.js";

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

// Body Parsers (raised limit so avatar data URLs fit)
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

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

// Contact Form Routes
app.use("/api/contact", contactRoutes);

// Funding Routes
app.use("/api/funding", fundingRoutes);

// Image Upload Routes (imgBB)
app.use("/api/upload", uploadRoutes);

// Public Blood-Donation Chatbot Routes
app.use("/api/chatbot", chatbotRoutes);



export default app;
