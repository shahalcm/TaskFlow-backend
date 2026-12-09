export type UserRole = "admin" | "project_manager" | "team_member";

export interface NotificationPreferences {
  emailNotifications: boolean;
  taskAssigned: boolean;
  taskDeadlineReminder: boolean;
  taskCommentMention: boolean;
  projectUpdates: boolean;
  weeklyDigest: boolean;
}

export interface UserPreferences {
  theme: "light" | "dark" | "system";
  compactMode: boolean;
  language: string;
  timezone: string;
  notifications: NotificationPreferences;
}

export interface SafeUserDTO {
  id: string;
  fullName: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl: string | null;
  jobTitle?: string;
  department?: string;
  bio?: string;
  phone?: string;
  timezone?: string;
  joinedAt: string;
  isActive: boolean;
  lastLogin?: string | null;
}

export interface TeamMemberDTO extends SafeUserDTO {
  assignedProjectsCount: number;
  activeTasksCount: number;
  completedTasksCount: number;
  assignedProjects?: Array<{
    id: string;
    name: string;
    status: string;
  }>;
}
