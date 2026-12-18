
import mongoose from "mongoose";

const connectDatabase = async (): Promise<void> => {
  try {
    const databaseUri = process.env.MONGODB_URI;

    if (!databaseUri) {
      throw new Error("MONGODB_URI is missing in environment variables");
    }

    await mongoose.connect(databaseUri);

    console.log("REDORA Database connected successfully!");
  } catch (error) {
    console.error("Database connection failed:", error);
    process.exit(1);
  }
};

export default connectDatabase;
