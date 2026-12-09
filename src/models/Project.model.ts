import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { ProjectStatus } from "../types/project.types";

export interface IProject extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  description: string;
  status: ProjectStatus;
  startDate: Date;
  endDate: Date;
  owner: mongoose.Types.ObjectId;
  manager: mongoose.Types.ObjectId;
  members: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const projectSchema = new Schema<IProject>(
  {
    name: {
      type: String,
      required: [true, "Project name is required"],
      trim: true,
      minlength: [2, "Project name must be at least 2 characters"],
      maxlength: [100, "Project name cannot exceed 100 characters"],
    },
    description: {
      type: String,
      required: [true, "Project description is required"],
      trim: true,
      maxlength: [1500, "Project description cannot exceed 1500 characters"],
    },
    status: {
      type: String,
      enum: [
        "planning",
        "active",
        "on_hold",
        "completed",
        "archived",
        "cancelled",
      ],
      default: "active",
    },
    startDate: {
      type: Date,
      required: [true, "Start date is required"],
    },
    endDate: {
      type: Date,
      required: [true, "Deadline date is required"],
      validate: {
        validator(this: IProject, value: Date) {
          if (!this.startDate || !value) return true;
          return value.getTime() >= this.startDate.getTime();
        },
        message: "Project deadline must be on or after the start date",
      },
    },
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    manager: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    members: [
      {
        type: Schema.Types.ObjectId,
        ref: "User",
      },
    ],
  },
  {
    collection: "projects",
    timestamps: true,
  }
);

projectSchema.index({ owner: 1 });
projectSchema.index({ manager: 1 });
projectSchema.index({ members: 1 });
projectSchema.index({ status: 1, createdAt: -1 });

export const Project: Model<IProject> =
  mongoose.models.Project || mongoose.model<IProject>("Project", projectSchema);
