import type { Request, Response } from "express";
import { notificationService } from "../services/notification.service";
import { sendSuccess } from "../utils/ApiResponse";
import { asyncHandler } from "../utils/asyncHandler";

export const notificationController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const { notifications, pagination } =
      await notificationService.listNotifications(req.authUser!.id, req.query);
    return sendSuccess(res, notifications, { pagination });
  }),

  unreadCount: asyncHandler(async (req: Request, res: Response) => {
    const unreadCount = await notificationService.getUnreadCount(
      req.authUser!.id
    );
    return sendSuccess(res, { unreadCount });
  }),

  markRead: asyncHandler(async (req: Request, res: Response) => {
    const notification = await notificationService.markAsRead(
      req.params.id,
      req.authUser!.id
    );
    return sendSuccess(res, notification, {
      message: "Notification marked as read",
    });
  }),

  markAllRead: asyncHandler(async (req: Request, res: Response) => {
    const result = await notificationService.markAllAsRead(req.authUser!.id);
    return sendSuccess(res, result, {
      message: "All notifications marked as read",
    });
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    await notificationService.deleteNotification(
      req.params.id,
      req.authUser!.id
    );
    return sendSuccess(res, null, {
      message: "Notification deleted successfully",
    });
  }),
};
