import { Activity } from "../models/Activity.model";
import { Project } from "../models/Project.model";
import { Task } from "../models/Task.model";
import type { SafeUserDTO, UserRole } from "../types/auth.types";
import type { ActivityDTO, ActivityType } from "../types/task.types";
import { ApiError } from "../utils/ApiError";
import { toActivityDTO } from "../utils/dto";
import { assertValidObjectId } from "../utils/sanitize";

export async function recordActivity(input: {
  actorId: string;
  action: ActivityType;
  description: string;
  projectId?: string | null;
  taskId?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}): Promise<void> {
  await Activity.create({
    actor: input.actorId,
    action: input.action,
    description: input.description,
    project: input.projectId ?? null,
    task: input.taskId ?? null,
    metadata: input.metadata,
  });
}

export async function getAccessibleProjectIds(
  userId: string,
  role: UserRole
): Promise<string[] | null> {
  if (role === "admin") {
    return null; // Unrestricted access
  }

  const projects = await Project.find({
    $or: [{ owner: userId }, { manager: userId }, { members: userId }],
  })
    .select("_id")
    .lean();

  return projects.map((p) => p._id.toString());
}

export const activityService = {
  async listActivities(
    authUser: { id: string; role: UserRole },
    limit = 30
  ): Promise<ActivityDTO[]> {
    const safeLimit = Math.min(100, Math.max(1, limit));
    const accessibleProjectIds = await getAccessibleProjectIds(
      authUser.id,
      authUser.role
    );

    const filter =
      accessibleProjectIds === null
        ? {}
        : {
            $or: [
              { project: { $in: accessibleProjectIds } },
              { actor: authUser.id },
            ],
          };

    const docs = await Activity.find(filter)
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .populate("actor", "fullName email role avatarUrl createdAt isActive")
      .populate("project", "name status")
      .populate("task", "title");

    return docs.map(toActivityDTO);
  },

  async getProjectActivities(
    projectId: string,
    authUser: { id: string; role: UserRole; user: SafeUserDTO }
  ): Promise<ActivityDTO[]> {
    assertValidObjectId(projectId, "Project");

    const project = await Project.findById(projectId).lean();
    if (!project) {
      throw ApiError.notFound("Project not found");
    }

    if (authUser.role !== "admin") {
      const isMember =
        project.owner.toString() === authUser.id ||
        project.manager.toString() === authUser.id ||
        project.members.some((m) => m.toString() === authUser.id);
      if (!isMember) {
        throw ApiError.forbidden("You do not have access to this project");
      }
    }

    const docs = await Activity.find({ project: projectId })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("actor", "fullName email role avatarUrl createdAt isActive")
      .populate("project", "name status")
      .populate("task", "title");

    return docs.map(toActivityDTO);
  },

  async getTaskActivities(
    taskId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<ActivityDTO[]> {
    assertValidObjectId(taskId, "Task");

    const task = await Task.findById(taskId).lean();
    if (!task) {
      throw ApiError.notFound("Task not found");
    }

    if (authUser.role !== "admin") {
      const project = await Project.findById(task.project).lean();
      if (!project) {
        throw ApiError.notFound("Parent project not found");
      }
      const isProjectMember =
        project.owner.toString() === authUser.id ||
        project.manager.toString() === authUser.id ||
        project.members.some((m) => m.toString() === authUser.id);

      const isTaskInvolved =
        task.assignedTo?.toString() === authUser.id ||
        task.createdBy.toString() === authUser.id;

      if (!isProjectMember && !isTaskInvolved) {
        throw ApiError.forbidden("You do not have access to this task");
      }
    }

    const docs = await Activity.find({ task: taskId })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("actor", "fullName email role avatarUrl createdAt isActive")
      .populate("project", "name status")
      .populate("task", "title");

    return docs.map(toActivityDTO);
  },
};
