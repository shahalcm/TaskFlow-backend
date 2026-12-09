import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { NotificationType } from "../types/task.types";

export interface INotification extends Document {
  _id: mongoose.Types.ObjectId;
  recipient: mongoose.Types.ObjectId;
  sender?: mongoose.Types.ObjectId | null;
  type: NotificationType;
  title: string;
  message: string;
  relatedProject?: mongoose.Types.ObjectId | null;
  relatedTask?: mongoose.Types.ObjectId | null;
  actionUrl?: string;
  isRead: boolean;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipient: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    sender: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    type: {
      type: String,
      enum: [
        "task_assigned",
        "deadline_approaching",
        "task_completed",
        "task_comment",
        "project_member_added",
      ],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    relatedProject: {
      type: Schema.Types.ObjectId,
      ref: "Project",
      default: null,
    },
    relatedTask: {
      type: Schema.Types.ObjectId,
      ref: "Task",
      default: null,
    },
    actionUrl: {
      type: String,
      default: undefined,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  {
    collection: "notifications",
    timestamps: { createdAt: true, updatedAt: false },
  }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

export const Notification: Model<INotification> =
  mongoose.models.Notification ||
  mongoose.model<INotification>("Notification", notificationSchema);
