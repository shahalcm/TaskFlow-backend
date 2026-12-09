import { connectDatabase, disconnectDatabase } from "../config/database";
import { env } from "../config/env";
import { User } from "../models/User.model";
import type { UserRole } from "../types/auth.types";
import { logger } from "../utils/logger";

interface SeedAccount {
  fullName: string;
  email: string;
  password: string;
  role: UserRole;
  jobTitle: string;
  department: string;
}

const DEFAULT_DEV_ACCOUNTS: SeedAccount[] = [
  {
    fullName: "Alex Mercer",
    email: "admin@taskflow.io",
    password: "Admin@1234",
    role: "admin",
    jobTitle: "Workspace Administrator",
    department: "Operations",
  },
  {
    fullName: "Jordan Lee",
    email: "manager@taskflow.io",
    password: "Manager@1234",
    role: "project_manager",
    jobTitle: "Engineering Manager",
    department: "Product Engineering",
  },
  {
    fullName: "Taylor Brooks",
    email: "member@taskflow.io",
    password: "Member@1234",
    role: "team_member",
    jobTitle: "Software Engineer",
    department: "Product Engineering",
  },
];

async function seedUsers(): Promise<void> {
  if (env.NODE_ENV === "production") {
    throw new Error("Refusing to run dev seed script in production environment");
  }

  await connectDatabase(env.MONGODB_URI);

  for (const account of DEFAULT_DEV_ACCOUNTS) {
    const existing = await User.findOne({ email: account.email });
    if (existing) {
      logger.info({ email: account.email, role: existing.role }, "Seed user already exists");
      continue;
    }

    await User.create({
      fullName: account.fullName,
      email: account.email,
      password: account.password,
      role: account.role,
      jobTitle: account.jobTitle,
      department: account.department,
      isActive: true,
    });

    logger.info({ email: account.email, role: account.role }, "Created seed user");
  }

  await disconnectDatabase();
}

seedUsers()
  .then(() => {
    process.exit(0);
  })
  .catch(async (error) => {
    logger.error({ err: error }, "Failed to seed development users");
    await disconnectDatabase();
    process.exit(1);
  });
