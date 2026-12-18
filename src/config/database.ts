
import mongoose from "mongoose";

let connectionPromise: Promise<typeof mongoose> | null = null;

const connectDatabase = async (): Promise<void> => {
  const databaseUri = process.env.MONGODB_URI;

  if (!databaseUri) {
    throw new Error("MONGODB_URI is missing in environment variables.");
  }

  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(databaseUri).catch((error) => {
      connectionPromise = null;
      throw error;
    });
  }

  await connectionPromise;

  console.log("REDORA Mongoose connected successfully!");
};

export default connectDatabase;
