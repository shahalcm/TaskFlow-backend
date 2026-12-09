import { z } from "zod";
import type { ProjectStatus } from "../types/project.types";

const PROJECT_STATUS_VALUES: [ProjectStatus, ...ProjectStatus[]] = [
  "planning",
  "active",
  "on_hold",
  "completed",
  "archived",
  "cancelled",
];

const normalizedStatus = z
  .string()
  .trim()
  .transform((val) => val.toLowerCase())
  .pipe(z.enum(PROJECT_STATUS_VALUES));

const isoDateString = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(new Date(val).getTime()), {
    message: "Invalid date format",
  });

export const createProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Project name must be at least 2 characters")
      .max(100, "Project name cannot exceed 100 characters"),
    description: z
      .string()
      .trim()
      .min(3, "Project description must be at least 3 characters")
      .max(1500, "Description cannot exceed 1500 characters"),
    startDate: isoDateString,
    endDate: isoDateString,
    status: normalizedStatus.optional().default("active"),
    managerId: z.string().trim().optional(),
    manager: z.string().trim().optional(),
    memberIds: z.array(z.string().trim()).optional(),
    members: z.array(z.string().trim()).optional(),
  })
  .refine(
    (data) => new Date(data.endDate).getTime() >= new Date(data.startDate).getTime(),
    {
      message: "Project deadline must be on or after the start date",
      path: ["endDate"],
    }
  )
  .transform((data) => ({
    name: data.name,
    description: data.description,
    startDate: data.startDate,
    endDate: data.endDate,
    status: data.status,
    managerId: data.managerId || data.manager,
    memberIds: data.memberIds ?? data.members ?? [],
  }));

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().min(3).max(1500).optional(),
    startDate: isoDateString.optional(),
    endDate: isoDateString.optional(),
    status: normalizedStatus.optional(),
    managerId: z.string().trim().optional(),
    manager: z.string().trim().optional(),
    memberIds: z.array(z.string().trim()).optional(),
    members: z.array(z.string().trim()).optional(),
  })
  .refine(
    (data) => {
      if (!data.startDate || !data.endDate) return true;
      return (
        new Date(data.endDate).getTime() >= new Date(data.startDate).getTime()
      );
    },
    {
      message: "Project deadline must be on or after the start date",
      path: ["endDate"],
    }
  )
  .transform((data) => ({
    ...(data.name !== undefined ? { name: data.name } : {}),
    ...(data.description !== undefined ? { description: data.description } : {}),
    ...(data.startDate !== undefined ? { startDate: data.startDate } : {}),
    ...(data.endDate !== undefined ? { endDate: data.endDate } : {}),
    ...(data.status !== undefined ? { status: data.status } : {}),
    ...(data.managerId || data.manager
      ? { managerId: data.managerId || data.manager }
      : {}),
    ...(data.memberIds !== undefined || data.members !== undefined
      ? { memberIds: data.memberIds ?? data.members ?? [] }
      : {}),
  }));

export const addProjectMembersSchema = z
  .object({
    userId: z.string().trim().optional(),
    memberIds: z.array(z.string().trim()).optional(),
  })
  .refine(
    (data) =>
      Boolean(data.userId) ||
      (Array.isArray(data.memberIds) && data.memberIds.length > 0),
    {
      message: "Provide userId or memberIds to add to the project",
    }
  )
  .transform((data) => ({
    userIds: data.memberIds ?? (data.userId ? [data.userId] : []),
  }));
