import type { Request, Response } from "express";
import { activityService } from "../services/activity.service";
import { sendSuccess } from "../utils/ApiResponse";
import { asyncHandler } from "../utils/asyncHandler";

export const activityController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const limit = Number(req.query.limit) || 30;
    const activities = await activityService.listActivities(
      req.authUser!,
      limit
    );
    return sendSuccess(res, activities);
  }),

  listByProject: asyncHandler(async (req: Request, res: Response) => {
    const activities = await activityService.getProjectActivities(
      req.params.projectId,
      req.authUser!
    );
    return sendSuccess(res, activities);
  }),

  listByTask: asyncHandler(async (req: Request, res: Response) => {
    const activities = await activityService.getTaskActivities(
      req.params.taskId,
      req.authUser!
    );
    return sendSuccess(res, activities);
  }),
};
