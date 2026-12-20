import { Router } from "express";
import { createContactMessage } from "./contact.controller.js";

const router = Router();

// Public: Submit a contact form message
router.post("/", createContactMessage);

export default router;
