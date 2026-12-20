import { Router } from "express";
import { uploadAvatar } from "./upload.controller.js";

const router = Router();

// Public: Upload an avatar image to imgBB (used during registration)
router.post("/avatar", uploadAvatar);

export default router;
