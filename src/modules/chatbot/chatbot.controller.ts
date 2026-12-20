import type { RequestHandler } from "express";
import {
  BLOOD_DONATION_DISCLAIMER,
  ChatbotConfigurationError,
  ChatbotUpstreamError,
  generateBloodDonationAnswer,
  type ChatTurn,
} from "./chatbot.service.js";

const MAX_MESSAGE_LENGTH = 600;
const MIN_MESSAGE_LENGTH = 2;
const MAX_HISTORY_TURNS = 6;
const MAX_HISTORY_CONTENT_LENGTH = 1500;

// Lightweight in-memory abuse protection for the public, AI-backed endpoint.
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const requestLog = new Map<string, number[]>();

function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (requestLog.get(clientKey) || []).filter(
    (timestamp) => timestamp > cutoff
  );

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    requestLog.set(clientKey, recent);
    return true;
  }

  recent.push(now);
  requestLog.set(clientKey, recent);

  // Keep the map from growing without bound on a long-running server.
  if (requestLog.size > 500) {
    for (const [key, timestamps] of requestLog) {
      if (timestamps.every((timestamp) => timestamp <= cutoff)) {
        requestLog.delete(key);
      }
    }
  }

  return false;
}

function sanitizeText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

function parseHistory(rawHistory: unknown): ChatTurn[] | null {
  if (rawHistory === undefined) return [];

  if (!Array.isArray(rawHistory) || rawHistory.length > 20) {
    return null;
  }

  const turns: ChatTurn[] = [];

  for (const item of rawHistory.slice(-MAX_HISTORY_TURNS)) {
    if (!item || typeof item !== "object") return null;

    const { role, content } = item as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") return null;
    if (typeof content !== "string") return null;

    const cleaned = sanitizeText(content);
    if (!cleaned || cleaned.length > MAX_HISTORY_CONTENT_LENGTH) return null;

    turns.push({ role, content: cleaned });
  }

  return turns;
}

// POST /api/chatbot/ask - public blood-donation knowledge assistant
export const askChatbot: RequestHandler = async (req, res) => {
  const clientKey = req.ip || req.socket.remoteAddress || "unknown";

  if (isRateLimited(clientKey)) {
    res.setHeader("Retry-After", String(RATE_LIMIT_WINDOW_MS / 1000));
    res.status(429).json({
      success: false,
      message:
        "You have asked several questions in a short time. Please wait a few minutes and try again.",
    });
    return;
  }

  const body = (req.body ?? {}) as { message?: unknown; history?: unknown };

  if (typeof body.message !== "string") {
    res.status(400).json({
      success: false,
      message: "Please enter a question about blood donation.",
    });
    return;
  }

  const message = sanitizeText(body.message);

  if (message.length < MIN_MESSAGE_LENGTH) {
    res.status(400).json({
      success: false,
      message: "Please enter a question about blood donation.",
    });
    return;
  }

  if (message.length > MAX_MESSAGE_LENGTH) {
    res.status(400).json({
      success: false,
      message: `Questions can be up to ${MAX_MESSAGE_LENGTH} characters long.`,
    });
    return;
  }

  const history = parseHistory(body.history);
  if (history === null) {
    res.status(400).json({
      success: false,
      message: "Invalid conversation history.",
    });
    return;
  }

  try {
    const reply = await generateBloodDonationAnswer(message, history);

    res.status(200).json({
      success: true,
      data: {
        reply,
        disclaimer: BLOOD_DONATION_DISCLAIMER,
      },
    });
  } catch (error) {
    if (error instanceof ChatbotConfigurationError) {
      console.error("Chatbot configuration error:", error.message);
      res.status(503).json({
        success: false,
        message:
          "The blood donation assistant is not configured yet. Please try again later.",
      });
      return;
    }

    if (error instanceof ChatbotUpstreamError) {
      console.error("Chatbot upstream error:", error.message);

      // Free/keyless providers throttle with 402 or 429; tell users to retry soon.
      if (error.status === 402 || error.status === 429) {
        res.status(429).json({
          success: false,
          message:
            "Buddy's AI service is busy or cooling down right now. Please wait about a minute and try again.",
        });
        return;
      }

      res.status(502).json({
        success: false,
        message:
          "Buddy could not reach the AI service right now. Please try again in a moment.",
      });
      return;
    }

    console.error("Chatbot error:", error);
    res.status(500).json({
      success: false,
      message: "Something went wrong while answering. Please try again.",
    });
  }
};
