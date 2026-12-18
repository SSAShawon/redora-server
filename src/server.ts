
import dotenv from "dotenv";
dotenv.config();

import { setServers } from "node:dns";
import app from "./app.js";
import connectDatabase from "./config/database.js";
import { connectMongoClient } from "./config/mongodb.js";

// Configure DNS resolver
setServers(["8.8.8.8", "8.8.4.4"]);

const PORT = process.env.PORT || 4000;

const startServer = async () => {
  try {
    await connectDatabase();
    await connectMongoClient();

    app.listen(PORT, () => {
      console.log(`REDORA Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start REDORA server:", error);
    process.exit(1);
  }
};

startServer();
