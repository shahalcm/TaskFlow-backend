import type { Request, Response } from "express";
import { dashboardService } from "../services/dashboard.service";
import { sendSuccess } from "../utils/ApiResponse";
import { asyncHandler } from "../utils/asyncHandler";

export const dashboardController = {
  stats: asyncHandler(async (req: Request, res: Response) => {
    const stats = await dashboardService.getStats(req.authUser!);
    return sendSuccess(res, stats);
  }),

  analytics: asyncHandler(async (req: Request, res: Response) => {
    const analytics = await dashboardService.getAnalytics(req.authUser!);
    return sendSuccess(res, analytics);
  }),

  recentActivities: asyncHandler(async (req: Request, res: Response) => {
    const limit = Number(req.query.limit) || 15;
    const activities = await dashboardService.getRecentActivities(
      req.authUser!,
      limit
    );
    return sendSuccess(res, activities);
  }),

  myTasks: asyncHandler(async (req: Request, res: Response) => {
    const tasks = await dashboardService.getMyAssignedTasks(req.authUser!);
    return sendSuccess(res, tasks);
  }),
};
