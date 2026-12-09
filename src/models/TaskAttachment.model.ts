import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ITaskAttachment extends Document {
  _id: mongoose.Types.ObjectId;
  task: mongoose.Types.ObjectId;
  filename: string;
  mimeType: string;
  size: number;
  data: Buffer;
  uploadedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const taskAttachmentSchema = new Schema<ITaskAttachment>(
  {
    task: {
      type: Schema.Types.ObjectId,
      ref: "Task",
      required: true,
      index: true,
    },
    filename: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    mimeType: {
      type: String,
      required: true,
    },
    size: {
      type: Number,
      required: true,
      min: 1,
    },
    data: {
      type: Buffer,
      required: true,
      select: false,
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    collection: "task_attachments",
    timestamps: true,
  }
);

taskAttachmentSchema.index({ task: 1, createdAt: -1 });

export const TaskAttachment: Model<ITaskAttachment> =
  mongoose.models.TaskAttachment ||
  mongoose.model<ITaskAttachment>("TaskAttachment", taskAttachmentSchema);
