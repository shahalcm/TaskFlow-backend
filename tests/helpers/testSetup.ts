import mongoose from "mongoose";
import { createApp } from "../../src/app";
import { connectDatabase, disconnectDatabase } from "../../src/config/database";
import { User } from "../../src/models/User.model";
import type { UserRole } from "../../src/types/auth.types";
import { generateAccessToken } from "../../src/utils/generateToken";

export const app = createApp();

export async function connectTestDb(): Promise<void> {
  process.env.NODE_ENV = "test";
  await connectDatabase("mongodb://127.0.0.1:27017/taskflow_test");
}

export async function clearTestDb(): Promise<void> {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
}

export async function closeTestDb(): Promise<void> {
  await disconnectDatabase();
}

export async function seedUser(input: {
  fullName: string;
  email: string;
  password?: string;
  role?: UserRole;
}) {
  const user = await User.create({
    fullName: input.fullName,
    email: input.email,
    password: input.password ?? "Password123",
    role: input.role ?? "team_member",
    isActive: true,
  });

  const token = generateAccessToken(user._id.toString(), user.role);
  return { user, token, id: user._id.toString() };
}
