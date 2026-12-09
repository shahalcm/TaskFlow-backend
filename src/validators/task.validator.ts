import { z } from "zod";
import type { TaskPriority, TaskStatus } from "../types/task.types";

const TASK_STATUS_VALUES: [TaskStatus, ...TaskStatus[]] = [
  "todo",
  "pending",
  "in_progress",
  "completed",
];

const TASK_PRIORITY_VALUES: [TaskPriority, ...TaskPriority[]] = [
  "low",
  "medium",
  "high",
  "urgent",
];

const normalizedTaskStatus = z
  .string()
  .trim()
  .transform((v) => v.toLowerCase())
  .pipe(z.enum(TASK_STATUS_VALUES));

const normalizedTaskPriority = z
  .string()
  .trim()
  .transform((v) => v.toLowerCase())
  .pipe(z.enum(TASK_PRIORITY_VALUES));

const isoDateString = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(new Date(val).getTime()), {
    message: "Invalid date format",
  });

export const createTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, "Task title must be at least 2 characters")
      .max(150, "Task title cannot exceed 150 characters"),
    description: z.string().trim().max(2000).optional().default(""),
    projectId: z.string().trim().optional(),
    project: z.string().trim().optional(),
    assigneeId: z.string().trim().nullable().optional(),
    assignedTo: z.string().trim().nullable().optional(),
    priority: normalizedTaskPriority.optional().default("medium"),
    status: normalizedTaskStatus.optional().default("pending"),
    startDate: isoDateString.nullable().optional(),
    dueDate: isoDateString,
  })
  .refine((data) => Boolean(data.projectId || data.project), {
    message: "Project ID is required",
    path: ["projectId"],
  })
  .refine(
    (data) => {
      if (!data.startDate) return true;
      return (
        new Date(data.dueDate).getTime() >= new Date(data.startDate).getTime()
      );
    },
    {
      message: "Due date must be on or after the start date",
      path: ["dueDate"],
    }
  )
  .transform((data) => ({
    title: data.title,
    description: data.description,
    projectId: (data.projectId || data.project)!,
    assigneeId:
      data.assigneeId !== undefined
        ? data.assigneeId
        : data.assignedTo !== undefined
          ? data.assignedTo
          : null,
    priority: data.priority,
    status: data.status,
    startDate: data.startDate ?? null,
    dueDate: data.dueDate,
  }));

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(2).max(150).optional(),
    description: z.string().trim().max(2000).optional(),
    projectId: z.string().trim().optional(),
    project: z.string().trim().optional(),
    assigneeId: z.string().trim().nullable().optional(),
    assignedTo: z.string().trim().nullable().optional(),
    priority: normalizedTaskPriority.optional(),
    status: normalizedTaskStatus.optional(),
    startDate: isoDateString.nullable().optional(),
    dueDate: isoDateString.optional(),
  })
  .refine(
    (data) => {
      if (!data.startDate || !data.dueDate) return true;
      return (
        new Date(data.dueDate).getTime() >= new Date(data.startDate).getTime()
      );
    },
    {
      message: "Due date must be on or after the start date",
      path: ["dueDate"],
    }
  )
  .transform((data) => {
    const resolvedProjectId = data.projectId ?? data.project;
    const hasAssignee =
      data.assigneeId !== undefined || data.assignedTo !== undefined;
    const resolvedAssignee =
      data.assigneeId !== undefined ? data.assigneeId : data.assignedTo;

    return {
      ...(data.title !== undefined ? { title: data.title } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(resolvedProjectId !== undefined
        ? { projectId: resolvedProjectId }
        : {}),
      ...(hasAssignee ? { assigneeId: resolvedAssignee ?? null } : {}),
      ...(data.priority !== undefined ? { priority: data.priority } : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
      ...(data.startDate !== undefined ? { startDate: data.startDate } : {}),
      ...(data.dueDate !== undefined ? { dueDate: data.dueDate } : {}),
    };
  });

export const updateTaskStatusSchema = z.object({
  status: normalizedTaskStatus,
});
