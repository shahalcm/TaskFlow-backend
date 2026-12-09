import bcrypt from "bcryptjs";
import mongoose, { Schema, type Document, type Model } from "mongoose";
import { env } from "../config/env";
import type { UserPreferences, UserRole } from "../types/auth.types";

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  fullName: string;
  email: string;
  password: string;
  avatarUrl: string | null;
  role: UserRole;
  jobTitle?: string;
  department?: string;
  bio?: string;
  phone?: string;
  timezone?: string;
  preferences: UserPreferences;
  isActive: boolean;
  lastLogin: Date | null;
  refreshTokenHash?: string | null;
  resetPasswordTokenHash?: string | null;
  resetPasswordExpiresAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidate: string): Promise<boolean>;
}

const userSchema = new Schema<IUser>(
  {
    fullName: {
      type: String,
      required: [true, "Full name is required"],
      trim: true,
      minlength: [2, "Full name must be at least 2 characters"],
      maxlength: [80, "Full name cannot exceed 80 characters"],
    },
    email: {
      type: String,
      required: [true, "Email address is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Invalid email format"],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must be at least 8 characters"],
      select: false,
    },
    avatarUrl: {
      type: String,
      default: null,
    },
    role: {
      type: String,
      enum: ["admin", "project_manager", "team_member"],
      default: "team_member",
    },
    jobTitle: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },
    department: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 30,
      default: "",
    },
    timezone: {
      type: String,
      trim: true,
      maxlength: 60,
      default: "UTC",
    },
    preferences: {
      theme: {
        type: String,
        enum: ["light", "dark", "system"],
        default: "light",
      },
      compactMode: {
        type: Boolean,
        default: false,
      },
      language: {
        type: String,
        default: "en-US",
      },
      timezone: {
        type: String,
        default: "UTC",
      },
      notifications: {
        emailNotifications: { type: Boolean, default: true },
        taskAssigned: { type: Boolean, default: true },
        taskDeadlineReminder: { type: Boolean, default: true },
        taskCommentMention: { type: Boolean, default: true },
        projectUpdates: { type: Boolean, default: true },
        weeklyDigest: { type: Boolean, default: false },
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLogin: {
      type: Date,
      default: null,
    },
    refreshTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    resetPasswordTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    resetPasswordExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
  },
  {
    collection: "users",
    timestamps: true,
  }
);

userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ fullName: "text", email: "text" });

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) {
    return next();
  }
  const salt = await bcrypt.genSalt(env.BCRYPT_SALT_ROUNDS);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = async function (
  candidate: string
): Promise<boolean> {
  return bcrypt.compare(candidate, this.password);
};

export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", userSchema);
