import type mongoose from "mongoose";
import type { IActivity } from "../models/Activity.model";
import type { IComment } from "../models/Comment.model";
import type { INotification } from "../models/Notification.model";
import type { IProject } from "../models/Project.model";
import type { ITask } from "../models/Task.model";
import type { ITaskAttachment } from "../models/TaskAttachment.model";
import type { IUser } from "../models/User.model";
import type { SafeUserDTO } from "../types/auth.types";
import type { ProjectDTO, ProjectSummaryDTO } from "../types/project.types";
import type {
  ActivityDTO,
  CommentDTO,
  NotificationDTO,
  TaskAttachmentDTO,
  TaskDTO,
} from "../types/task.types";

type PopulatedLike<T> = T | mongoose.Types.ObjectId | null | undefined;

function isPopulatedDoc<T extends { _id: mongoose.Types.ObjectId }>(
  val: PopulatedLike<T>
): val is T {
  return (
    val !== null &&
    val !== undefined &&
    typeof val === "object" &&
    "_id" in val &&
    Object.keys(val).length > 1
  );
}

export function toUserDTO(user: IUser): SafeUserDTO {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    name: user.fullName,
    email: user.email,
    role: user.role,
    avatarUrl: user.avatarUrl ?? null,
    jobTitle: user.jobTitle || undefined,
    department: user.department || undefined,
    bio: user.bio || undefined,
    phone: user.phone || undefined,
    timezone: user.timezone || undefined,
    joinedAt: user.createdAt.toISOString(),
    isActive: user.isActive,
    lastLogin: user.lastLogin ? user.lastLogin.toISOString() : null,
  };
}

function toUserRef(val: PopulatedLike<IUser>): SafeUserDTO | null {
  if (!val) return null;
  if (isPopulatedDoc<IUser>(val)) {
    return toUserDTO(val);
  }
  return {
    id: val.toString(),
    fullName: "Team Member",
    name: "Team Member",
    email: "",
    role: "team_member",
    avatarUrl: null,
    joinedAt: new Date(0).toISOString(),
    isActive: true,
  };
}

function toProjectSummaryRef(
  val: PopulatedLike<IProject>
): ProjectSummaryDTO | undefined {
  if (!val) return undefined;
  if (isPopulatedDoc<IProject>(val)) {
    return {
      id: val._id.toString(),
      name: val.name,
      status: val.status,
    };
  }
  return {
    id: val.toString(),
    name: "Project",
  };
}

export function toProjectDTO(
  project: IProject,
  stats: { totalTasks: number; completedTasks: number } = {
    totalTasks: 0,
    completedTasks: 0,
  }
): ProjectDTO {
  const progress =
    stats.totalTasks > 0
      ? Math.round((stats.completedTasks / stats.totalTasks) * 100)
      : 0;

  const ownerDoc = toUserRef(project.owner as unknown as PopulatedLike<IUser>);
  const managerDoc = toUserRef(
    project.manager as unknown as PopulatedLike<IUser>
  );
  const memberDocs = (project.members ?? [])
    .map((m) => toUserRef(m as unknown as PopulatedLike<IUser>))
    .filter((m): m is SafeUserDTO => Boolean(m));

  return {
    id: project._id.toString(),
    name: project.name,
    description: project.description,
    status: project.status,
    startDate: project.startDate.toISOString(),
    endDate: project.endDate.toISOString(),
    owner: ownerDoc ?? managerDoc!,
    manager: managerDoc ?? ownerDoc!,
    members: memberDocs,
    totalTasks: stats.totalTasks,
    completedTasks: stats.completedTasks,
    progress,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export function toTaskDTO(task: ITask, commentsCount = 0): TaskDTO {
  const projectSummary = toProjectSummaryRef(
    task.project as unknown as PopulatedLike<IProject>
  ) ?? {
    id: "",
    name: "Project",
  };

  return {
    id: task._id.toString(),
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    startDate: task.startDate ? task.startDate.toISOString() : null,
    dueDate: task.dueDate.toISOString(),
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    project: projectSummary,
    assignee: toUserRef(task.assignedTo as unknown as PopulatedLike<IUser>),
    reporter: toUserRef(task.createdBy as unknown as PopulatedLike<IUser>),
    commentsCount,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export function toCommentDTO(comment: IComment): CommentDTO {
  return {
    id: comment._id.toString(),
    taskId: comment.task.toString(),
    content: comment.content,
    author: toUserRef(comment.user as unknown as PopulatedLike<IUser>)!,
    createdAt: comment.createdAt.toISOString(),
    updatedAt: comment.updatedAt.toISOString(),
  };
}

export function toActivityDTO(activity: IActivity): ActivityDTO {
  const project = toProjectSummaryRef(
    activity.project as unknown as PopulatedLike<IProject>
  );

  let taskRef: { id: string; title: string } | undefined;
  if (activity.task) {
    const rawTask = activity.task as unknown as PopulatedLike<ITask>;
    if (isPopulatedDoc<ITask>(rawTask)) {
      taskRef = { id: rawTask._id.toString(), title: rawTask.title };
    } else {
      taskRef = { id: rawTask!.toString(), title: "Task" };
    }
  }

  return {
    id: activity._id.toString(),
    type: activity.action,
    action: activity.action,
    description: activity.description,
    actor: toUserRef(activity.actor as unknown as PopulatedLike<IUser>)!,
    ...(project ? { project } : {}),
    ...(taskRef ? { task: taskRef } : {}),
    ...(activity.metadata ? { metadata: activity.metadata } : {}),
    createdAt: activity.createdAt.toISOString(),
  };
}

export function toNotificationDTO(
  notification: INotification
): NotificationDTO {
  const actor = toUserRef(
    notification.sender as unknown as PopulatedLike<IUser>
  );

  return {
    id: notification._id.toString(),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    isRead: notification.isRead,
    actionUrl: notification.actionUrl,
    ...(actor ? { actor } : {}),
    ...(notification.relatedProject
      ? { relatedProject: notification.relatedProject.toString() }
      : {}),
    ...(notification.relatedTask
      ? { relatedTask: notification.relatedTask.toString() }
      : {}),
    createdAt: notification.createdAt.toISOString(),
  };
}

export function toTaskAttachmentDTO(
  attachment: ITaskAttachment
): TaskAttachmentDTO {
  return {
    id: attachment._id.toString(),
    taskId: attachment.task.toString(),
    filename: attachment.filename,
    mimeType: attachment.mimeType,
    size: attachment.size,
    uploadedBy: toUserRef(
      attachment.uploadedBy as unknown as PopulatedLike<IUser>
    ),
    createdAt: attachment.createdAt.toISOString(),
  };
}
