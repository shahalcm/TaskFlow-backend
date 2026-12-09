import { Notification } from "../models/Notification.model";
import type { NotificationDTO, NotificationType } from "../types/task.types";
import { ApiError } from "../utils/ApiError";
import { toNotificationDTO } from "../utils/dto";
import {
  buildPaginationMeta,
  parsePagination,
  type PaginationMeta,
} from "../utils/pagination";
import { assertValidObjectId } from "../utils/sanitize";

export async function createNotification(input: {
  recipientId: string;
  senderId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  relatedProjectId?: string | null;
  relatedTaskId?: string | null;
  actionUrl?: string;
}): Promise<void> {
  if (input.senderId && input.senderId === input.recipientId) {
    return; // Do not notify users for their own direct actions
  }

  await Notification.create({
    recipient: input.recipientId,
    sender: input.senderId ?? null,
    type: input.type,
    title: input.title,
    message: input.message,
    relatedProject: input.relatedProjectId ?? null,
    relatedTask: input.relatedTaskId ?? null,
    actionUrl: input.actionUrl,
  });
}

export const notificationService = {
  async listNotifications(
    userId: string,
    query: { unreadOnly?: unknown; page?: unknown; limit?: unknown }
  ): Promise<{ notifications: NotificationDTO[]; pagination: PaginationMeta }> {
    const unreadOnly =
      query.unreadOnly === true || query.unreadOnly === "true";
    const { page, limit, skip } = parsePagination(query, 25);

    const filter: Record<string, unknown> = { recipient: userId };
    if (unreadOnly) {
      filter.isRead = false;
    }

    const [docs, total] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("sender", "fullName email role avatarUrl createdAt isActive"),
      Notification.countDocuments(filter),
    ]);

    return {
      notifications: docs.map(toNotificationDTO),
      pagination: buildPaginationMeta(page, limit, total),
    };
  },

  async getUnreadCount(userId: string): Promise<number> {
    return Notification.countDocuments({ recipient: userId, isRead: false });
  },

  async markAsRead(
    notificationId: string,
    userId: string
  ): Promise<NotificationDTO> {
    assertValidObjectId(notificationId, "Notification");

    const doc = await Notification.findById(notificationId).populate(
      "sender",
      "fullName email role avatarUrl createdAt isActive"
    );

    if (!doc) {
      throw ApiError.notFound("Notification not found");
    }

    if (doc.recipient.toString() !== userId) {
      throw ApiError.forbidden(
        "You cannot modify another user's notification"
      );
    }

    if (!doc.isRead) {
      doc.isRead = true;
      await doc.save();
    }

    return toNotificationDTO(doc);
  },

  async markAllAsRead(userId: string): Promise<{ modifiedCount: number }> {
    const result = await Notification.updateMany(
      { recipient: userId, isRead: false },
      { $set: { isRead: true } }
    );
    return { modifiedCount: result.modifiedCount };
  },

  async deleteNotification(
    notificationId: string,
    userId: string
  ): Promise<void> {
    assertValidObjectId(notificationId, "Notification");

    const doc = await Notification.findById(notificationId);
    if (!doc) {
      throw ApiError.notFound("Notification not found");
    }

    if (doc.recipient.toString() !== userId) {
      throw ApiError.forbidden(
        "You cannot delete another user's notification"
      );
    }

    await doc.deleteOne();
  },
};
