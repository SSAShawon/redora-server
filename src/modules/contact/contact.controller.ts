import type { RequestHandler } from "express";
import { authDatabase } from "../../config/mongodb.js";

const contactCollection = authDatabase.collection("contact_messages");
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// POST /api/contact
export const createContactMessage: RequestHandler = async (req, res) => {
  try {
    const { name, email, subject, message } = req.body as {
      name?: unknown;
      email?: unknown;
      subject?: unknown;
      message?: unknown;
    };

    const errors: string[] = [];

    if (
      typeof name !== "string" ||
      name.trim().length < 2 ||
      name.trim().length > 100
    ) {
      errors.push("Name must be between 2 and 100 characters.");
    }

    if (
      typeof email !== "string" ||
      email.trim().length > 254 ||
      !EMAIL_REGEX.test(email.trim())
    ) {
      errors.push("Please provide a valid email address.");
    }

    if (
      typeof subject !== "string" ||
      subject.trim().length < 3 ||
      subject.trim().length > 150
    ) {
      errors.push("Subject must be between 3 and 150 characters.");
    }

    if (
      typeof message !== "string" ||
      message.trim().length < 10 ||
      message.trim().length > 2000
    ) {
      errors.push("Message must be between 10 and 2000 characters.");
    }

    if (errors.length > 0) {
      res.status(400).json({
        success: false,
        message: errors[0],
        errors,
      });
      return;
    }

    const result = await contactCollection.insertOne({
      name: (name as string).trim(),
      email: (email as string).trim().toLowerCase(),
      subject: (subject as string).trim(),
      message: (message as string).trim(),
      status: "new",
      createdAt: new Date(),
    });

    res.status(201).json({
      success: true,
      message: "Your message has been sent successfully.",
      data: { id: result.insertedId.toString() },
    });
  } catch (error) {
    console.error("Create contact message error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to send your message. Please try again later.",
    });
  }
};
