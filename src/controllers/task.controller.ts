import type { Request, Response } from "express";
import { activityService } from "../services/activity.service";
import { taskService } from "../services/task.service";
import { ApiError } from "../utils/ApiError";
import { sendSuccess } from "../utils/ApiResponse";
import { asyncHandler } from "../utils/asyncHandler";

export const taskController = {
  create: asyncHandler(async (req: Request, res: Response) => {
    const task = await taskService.createTask(req.body, req.authUser!);
    return sendSuccess(res, task, {
      statusCode: 201,
      message: "Task created successfully",
    });
  }),

  list: asyncHandler(async (req: Request, res: Response) => {
    const { tasks, pagination } = await taskService.listTasks(
      req.query,
      req.authUser!,
      false
    );
    return sendSuccess(res, tasks, { pagination });
  }),

  myTasks: asyncHandler(async (req: Request, res: Response) => {
    const { tasks, pagination } = await taskService.listTasks(
      req.query,
      req.authUser!,
      true
    );
    return sendSuccess(res, tasks, { pagination });
  }),

  overdue: asyncHandler(async (req: Request, res: Response) => {
    const { tasks, pagination } = await taskService.listTasks(
      { ...req.query, deadline: "overdue" },
      req.authUser!,
      false
    );
    return sendSuccess(res, tasks, { pagination });
  }),

  upcoming: asyncHandler(async (req: Request, res: Response) => {
    const { tasks, pagination } = await taskService.listTasks(
      { ...req.query, deadline: "this_week" },
      req.authUser!,
      false
    );
    return sendSuccess(res, tasks, { pagination });
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    const task = await taskService.getTaskById(req.params.id, req.authUser!);
    return sendSuccess(res, task);
  }),

  update: asyncHandler(async (req: Request, res: Response) => {
    const task = await taskService.updateTask(
      req.params.id,
      req.body,
      req.authUser!
    );
    return sendSuccess(res, task, {
      message: "Task updated successfully",
    });
  }),

  updateStatus: asyncHandler(async (req: Request, res: Response) => {
    const task = await taskService.updateTaskStatus(
      req.params.id,
      req.body.status,
      req.authUser!
    );
    return sendSuccess(res, task, {
      message: "Task status updated successfully",
    });
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    await taskService.deleteTask(req.params.id, req.authUser!);
    return sendSuccess(res, null, {
      message: "Task deleted successfully",
    });
  }),

  getActivities: asyncHandler(async (req: Request, res: Response) => {
    const activities = await activityService.getTaskActivities(
      req.params.id,
      req.authUser!
    );
    return sendSuccess(res, activities);
  }),

  listAttachments: asyncHandler(async (req: Request, res: Response) => {
    const attachments = await taskService.listAttachments(
      req.params.id,
      req.authUser!
    );
    return sendSuccess(res, attachments);
  }),

  uploadAttachment: asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) {
      throw ApiError.badRequest("Please attach a file to upload");
    }
    const attachment = await taskService.uploadAttachment(
      req.params.id,
      req.file,
      req.authUser!
    );
    return sendSuccess(res, attachment, {
      statusCode: 201,
      message: "File attached to task successfully",
    });
  }),

  downloadAttachment: asyncHandler(async (req: Request, res: Response) => {
    const file = await taskService.downloadAttachment(
      req.params.id,
      req.params.attachmentId,
      req.authUser!
    );
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${file.filename}"`
    );
    return res.send(file.data);
  }),

  deleteAttachment: asyncHandler(async (req: Request, res: Response) => {
    await taskService.deleteAttachment(
      req.params.id,
      req.params.attachmentId,
      req.authUser!
    );
    return sendSuccess(res, null, {
      message: "Attachment deleted successfully",
    });
  }),
};
