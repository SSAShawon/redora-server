
import "dotenv/config";

import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { jwt } from "better-auth/plugins";

import { mongoClient, authDatabase } from "./mongodb.js";

const secret = process.env.BETTER_AUTH_SECRET;

if (!secret || secret.length < 32) {
  throw new Error("BETTER_AUTH_SECRET must be at least 32 characters.");
}

export const auth = betterAuth({
  appName: "REDORA",

  baseURL: process.env.BETTER_AUTH_URL || "http://localhost:4000",

  secret,

  trustedOrigins: [
    process.env.CLIENT_URL || "http://localhost:3000",
  ],

  database: mongodbAdapter(authDatabase, {
    client: mongoClient,
  }),

  // Production cross-site cookie configuration
  advanced: {
    defaultCookieAttributes: {
      sameSite: "none",
      secure: true,
      httpOnly: true,
    },
  },

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },

  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "donor",
        input: false,
      },

      status: {
        type: "string",
        required: false,
        defaultValue: "active",
        input: false,
      },

      bloodGroup: {
        type: "string",
        required: true,
      },

      district: {
        type: "string",
        required: true,
      },

      upazila: {
        type: "string",
        required: true,
      },
    },
  },

  plugins: [
    jwt(),
  ],
});
