import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { ActivityType } from "../types/task.types";

export interface IActivity extends Document {
  _id: mongoose.Types.ObjectId;
  actor: mongoose.Types.ObjectId;
  project?: mongoose.Types.ObjectId | null;
  task?: mongoose.Types.ObjectId | null;
  action: ActivityType;
  description: string;
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: Date;
}

const activitySchema = new Schema<IActivity>(
  {
    actor: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    project: {
      type: Schema.Types.ObjectId,
      ref: "Project",
      default: null,
    },
    task: {
      type: Schema.Types.ObjectId,
      ref: "Task",
      default: null,
    },
    action: {
      type: String,
      enum: [
        "project_created",
        "project_updated",
        "project_deleted",
        "task_created",
        "task_assigned",
        "task_updated",
        "task_completed",
        "status_updated",
        "priority_changed",
        "deadline_modified",
        "comment_added",
        "member_added",
        "member_removed",
      ],
      required: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
  },
  {
    collection: "activities",
    timestamps: { createdAt: true, updatedAt: false },
  }
);

activitySchema.index({ createdAt: -1 });
activitySchema.index({ project: 1, createdAt: -1 });
activitySchema.index({ task: 1, createdAt: -1 });
activitySchema.index({ actor: 1, createdAt: -1 });

export const Activity: Model<IActivity> =
  mongoose.models.Activity ||
  mongoose.model<IActivity>("Activity", activitySchema);
