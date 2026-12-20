import { Router } from "express";
import { askChatbot } from "./chatbot.controller.js";

const router = Router();

// Public: Ask the blood-donation knowledge assistant
router.post("/ask", askChatbot);

export default router;
