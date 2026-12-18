
import "dotenv/config";
import { MongoClient } from "mongodb";

const databaseUri = process.env.MONGODB_URI;

if (!databaseUri) {
  throw new Error("MONGODB_URI is missing. Check your environment variables.");
}

export const mongoClient = new MongoClient(databaseUri);

let connectionPromise: Promise<MongoClient> | null = null;

export const connectMongoClient = async (): Promise<void> => {
  if (!connectionPromise) {
    connectionPromise = mongoClient.connect().catch((error) => {
      connectionPromise = null;
      throw error;
    });
  }

  await connectionPromise;
  console.log("REDORA MongoClient connected successfully!");
};

export const authDatabase = mongoClient.db("redora");
