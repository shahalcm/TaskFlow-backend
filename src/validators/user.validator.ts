import { z } from "zod";
import type { UserRole } from "../types/auth.types";

const USER_ROLE_VALUES: [UserRole, ...UserRole[]] = [
  "admin",
  "project_manager",
  "team_member",
];

const SAFE_AVATAR_URL_REGEX =
  /^(https?:\/\/[^\s]+|data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+)$/i;

export function isSafeAvatarUrl(value: string): boolean {
  return SAFE_AVATAR_URL_REGEX.test(value.trim());
}

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(80).optional(),
    name: z.string().trim().min(2).max(80).optional(),
    jobTitle: z.string().trim().max(80).optional(),
    department: z.string().trim().max(80).optional(),
    phone: z.string().trim().max(30).optional(),
    bio: z.string().trim().max(500).optional(),
    timezone: z.string().trim().max(60).optional(),
    avatarUrl: z
      .string()
      .trim()
      .max(2000)
      .refine((v) => v === "" || isSafeAvatarUrl(v), {
        message: "Avatar URL must use http(s) or a valid image data URI",
      })
      .nullable()
      .optional(),
  })
  .transform((data) => ({
    ...(data.fullName || data.name
      ? { fullName: (data.fullName ?? data.name)!.trim() }
      : {}),
    ...(data.jobTitle !== undefined ? { jobTitle: data.jobTitle } : {}),
    ...(data.department !== undefined ? { department: data.department } : {}),
    ...(data.phone !== undefined ? { phone: data.phone } : {}),
    ...(data.bio !== undefined ? { bio: data.bio } : {}),
    ...(data.timezone !== undefined ? { timezone: data.timezone } : {}),
    ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl || null } : {}),
  }));

export const updatePreferencesSchema = z.object({
  theme: z.enum(["light", "dark", "system"]).optional(),
  compactMode: z.boolean().optional(),
  language: z.string().trim().min(2).max(20).optional(),
  timezone: z.string().trim().min(2).max(60).optional(),
  notifications: z
    .object({
      emailNotifications: z.boolean().optional(),
      taskAssigned: z.boolean().optional(),
      taskDeadlineReminder: z.boolean().optional(),
      taskCommentMention: z.boolean().optional(),
      projectUpdates: z.boolean().optional(),
      weeklyDigest: z.boolean().optional(),
    })
    .optional(),
});

export const adminUpdateRoleSchema = z.object({
  role: z
    .string()
    .trim()
    .transform((v) => v.toLowerCase())
    .pipe(z.enum(USER_ROLE_VALUES)),
});

export const adminUpdateStatusSchema = z.object({
  isActive: z.boolean(),
});
