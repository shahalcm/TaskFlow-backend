import dns from "node:dns";
import mongoose from "mongoose";
import { logger } from "../utils/logger";
import { env } from "./env";

export async function connectDatabase(uri?: string): Promise<void> {
  const targetUri = uri ?? env.MONGODB_URI;

  const isSrvUri = targetUri.startsWith("mongodb+srv://");

  if (isSrvUri) {
    const currentServers = dns.getServers();
    if (
      currentServers.length === 0 ||
      currentServers.every((s) => s === "127.0.0.1" || s === "::1")
    ) {
      dns.setServers(["8.8.8.8", "1.1.1.1"]);
    }
  }

  mongoose.set("strictQuery", true);

  try {
    await mongoose.connect(targetUri, {
      serverSelectionTimeoutMS: 20000,
      connectTimeoutMS: 20000,
      ...(isSrvUri ? { family: 4 } : {}),
    });
    logger.info(
      { host: mongoose.connection.host, db: mongoose.connection.name },
      "Connected to MongoDB"
    );
  } catch (error) {
    logger.error({ err: error }, "MongoDB connection failed");
    throw error;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info("Disconnected from MongoDB");
  }
}
