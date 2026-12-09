import type { SafeUserDTO } from "./auth.types";

export type ProjectStatus =
  | "planning"
  | "active"
  | "on_hold"
  | "completed"
  | "archived"
  | "cancelled";

export interface ProjectSummaryDTO {
  id: string;
  name: string;
  status?: ProjectStatus;
}

export interface ProjectDTO {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  startDate: string;
  endDate: string;
  owner: SafeUserDTO;
  manager: SafeUserDTO;
  members: SafeUserDTO[];
  totalTasks: number;
  completedTasks: number;
  progress: number;
  createdAt: string;
  updatedAt: string;
}
