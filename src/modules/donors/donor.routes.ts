import { Router } from "express";
import { getPublicDonors } from "./donor.controller.js";

const router = Router();

// Public: Get active donor directory (safe public fields only)
router.get("/", getPublicDonors);

export default router;
