
import "dotenv/config";
import { MongoClient } from "mongodb";

const databaseUri = process.env.MONGODB_URI;

if (!databaseUri) {
  throw new Error("MONGODB_URI is missing. Check your .env file.");
}

export const mongoClient = new MongoClient(databaseUri);

export const connectMongoClient = async () => {
  await mongoClient.connect();
  console.log("REDORA MongoDB Client connected!");
};

export const authDatabase = mongoClient.db("redora");
