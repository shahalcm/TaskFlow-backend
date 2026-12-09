import type { SafeUserDTO } from "./auth.types";
import type { ProjectSummaryDTO } from "./project.types";

export type TaskStatus = "todo" | "pending" | "in_progress" | "completed";
export type TaskPriority = "low" | "medium" | "high" | "urgent";

export type ActivityType =
  | "project_created"
  | "project_updated"
  | "project_deleted"
  | "task_created"
  | "task_assigned"
  | "task_updated"
  | "task_completed"
  | "status_updated"
  | "priority_changed"
  | "deadline_modified"
  | "comment_added"
  | "member_added"
  | "member_removed";

export type NotificationType =
  | "task_assigned"
  | "deadline_approaching"
  | "task_completed"
  | "task_comment"
  | "project_member_added";

export interface TaskAttachmentDTO {
  id: string;
  taskId: string;
  filename: string;
  mimeType: string;
  size: number;
  uploadedBy: SafeUserDTO | null;
  createdAt: string;
}

export interface TaskDTO {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  startDate: string | null;
  dueDate: string;
  completedAt: string | null;
  project: ProjectSummaryDTO;
  assignee: SafeUserDTO | null;
  reporter: SafeUserDTO | null;
  commentsCount: number;
  attachments?: TaskAttachmentDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface CommentDTO {
  id: string;
  taskId: string;
  content: string;
  author: SafeUserDTO;
  createdAt: string;
  updatedAt?: string;
}

export interface ActivityDTO {
  id: string;
  type: ActivityType;
  action: ActivityType;
  description: string;
  actor: SafeUserDTO;
  project?: ProjectSummaryDTO;
  task?: {
    id: string;
    title: string;
  };
  metadata?: Record<string, string | number | boolean | null>;
  createdAt: string;
}

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  actionUrl?: string;
  actor?: SafeUserDTO;
  relatedProject?: string;
  relatedTask?: string;
  createdAt: string;
}
