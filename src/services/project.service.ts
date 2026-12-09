import mongoose from "mongoose";
import { Activity } from "../models/Activity.model";
import { Comment } from "../models/Comment.model";
import { Project, type IProject } from "../models/Project.model";
import { Task } from "../models/Task.model";
import { TaskAttachment } from "../models/TaskAttachment.model";
import { User } from "../models/User.model";
import type { UserRole } from "../types/auth.types";
import type { ProjectDTO, ProjectStatus } from "../types/project.types";
import type { ActivityDTO, TaskDTO } from "../types/task.types";
import { ApiError } from "../utils/ApiError";
import { toActivityDTO, toProjectDTO, toTaskDTO } from "../utils/dto";
import {
  buildPaginationMeta,
  parsePagination,
  type PaginationMeta,
} from "../utils/pagination";
import { assertValidObjectId, escapeRegex } from "../utils/sanitize";
import { recordActivity } from "./activity.service";
import { createNotification } from "./notification.service";

const USER_POPULATE_FIELDS =
  "fullName email role avatarUrl jobTitle department bio phone timezone createdAt isActive lastLogin";

export async function getProjectTaskStatsMap(
  projectIds: mongoose.Types.ObjectId[]
): Promise<Map<string, { totalTasks: number; completedTasks: number }>> {
  const map = new Map<string, { totalTasks: number; completedTasks: number }>();
  if (projectIds.length === 0) return map;

  const rows = await Task.aggregate<{
    _id: mongoose.Types.ObjectId;
    totalTasks: number;
    completedTasks: number;
  }>([
    { $match: { project: { $in: projectIds } } },
    {
      $group: {
        _id: "$project",
        totalTasks: { $sum: 1 },
        completedTasks: {
          $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
        },
      },
    },
  ]);

  for (const row of rows) {
    map.set(row._id.toString(), {
      totalTasks: row.totalTasks,
      completedTasks: row.completedTasks,
    });
  }
  return map;
}

export function isUserInProject(project: IProject, userId: string): boolean {
  return (
    project.owner.toString() === userId ||
    project.manager.toString() === userId ||
    project.members.some((m) => m.toString() === userId)
  );
}

export function canUserManageProject(
  project: IProject,
  userId: string,
  role: UserRole
): boolean {
  if (role === "admin") return true;
  if (role === "project_manager") {
    return (
      project.owner.toString() === userId ||
      project.manager.toString() === userId
    );
  }
  return false;
}

async function validateProjectUsers(
  managerId: string,
  memberIds: string[]
): Promise<{
  managerObjectId: mongoose.Types.ObjectId;
  memberObjectIds: mongoose.Types.ObjectId[];
}> {
  assertValidObjectId(managerId, "Project manager");
  for (const id of memberIds) {
    assertValidObjectId(id, "Team member");
  }

  const uniqueIds = Array.from(new Set([managerId, ...memberIds]));
  const users = await User.find({
    _id: { $in: uniqueIds },
    isActive: true,
  })
    .select("_id")
    .lean();

  if (users.length !== uniqueIds.length) {
    throw ApiError.badRequest(
      "One or more selected project managers or members do not exist or are inactive"
    );
  }

  return {
    managerObjectId: new mongoose.Types.ObjectId(managerId),
    memberObjectIds: uniqueIds.map((id) => new mongoose.Types.ObjectId(id)),
  };
}

async function populateProject(projectId: mongoose.Types.ObjectId | string) {
  return Project.findById(projectId)
    .populate("owner", USER_POPULATE_FIELDS)
    .populate("manager", USER_POPULATE_FIELDS)
    .populate("members", USER_POPULATE_FIELDS);
}

export const projectService = {
  async createProject(
    input: {
      name: string;
      description: string;
      startDate: string;
      endDate: string;
      status: ProjectStatus;
      managerId?: string;
      memberIds: string[];
    },
    authUser: { id: string; role: UserRole }
  ): Promise<ProjectDTO> {
    if (authUser.role !== "admin" && authUser.role !== "project_manager") {
      throw ApiError.forbidden(
        "Only administrators and project managers can create projects"
      );
    }

    const resolvedManagerId = input.managerId || authUser.id;
    const rawMembers = Array.from(
      new Set([authUser.id, resolvedManagerId, ...input.memberIds])
    );

    const { managerObjectId, memberObjectIds } = await validateProjectUsers(
      resolvedManagerId,
      rawMembers
    );

    const project = await Project.create({
      name: input.name,
      description: input.description,
      status: input.status,
      startDate: new Date(input.startDate),
      endDate: new Date(input.endDate),
      owner: new mongoose.Types.ObjectId(authUser.id),
      manager: managerObjectId,
      members: memberObjectIds,
    });

    await recordActivity({
      actorId: authUser.id,
      action: "project_created",
      description: `created project "${project.name}"`,
      projectId: project._id.toString(),
    });

    await Promise.all(
      memberObjectIds
        .map((id) => id.toString())
        .filter((memberId) => memberId !== authUser.id)
        .map((memberId) =>
          createNotification({
            recipientId: memberId,
            senderId: authUser.id,
            type: "project_member_added",
            title: "Added to Project",
            message: `You were added to project "${project.name}".`,
            relatedProjectId: project._id.toString(),
            actionUrl: `/projects/${project._id.toString()}`,
          })
        )
    );

    const populated = await populateProject(project._id);
    return toProjectDTO(populated!, { totalTasks: 0, completedTasks: 0 });
  },

  async listProjects(
    query: {
      search?: unknown;
      status?: unknown;
      managerId?: unknown;
      sortBy?: unknown;
      page?: unknown;
      limit?: unknown;
    },
    authUser: { id: string; role: UserRole }
  ): Promise<{ projects: ProjectDTO[]; pagination: PaginationMeta }> {
    const { page, limit, skip } = parsePagination(query, 12);
    const filter: Record<string, unknown> = {};

    if (authUser.role !== "admin") {
      filter.$or = [
        { owner: authUser.id },
        { manager: authUser.id },
        { members: authUser.id },
      ];
    }

    if (typeof query.search === "string" && query.search.trim().length > 0) {
      const regex = new RegExp(escapeRegex(query.search.trim()), "i");
      filter.$and = [
        {
          $or: [{ name: regex }, { description: regex }],
        },
      ];
    }

    if (
      typeof query.status === "string" &&
      query.status !== "all" &&
      query.status.trim().length > 0
    ) {
      filter.status = query.status.trim().toLowerCase();
    }

    if (
      typeof query.managerId === "string" &&
      query.managerId !== "all" &&
      query.managerId.trim().length > 0
    ) {
      assertValidObjectId(query.managerId.trim(), "Manager");
      filter.manager = query.managerId.trim();
    }

    const sortBy = typeof query.sortBy === "string" ? query.sortBy : "newest";
    let sortSpec: Record<string, 1 | -1> = { createdAt: -1 };
    if (sortBy === "deadline") sortSpec = { endDate: 1 };
    if (sortBy === "name") sortSpec = { name: 1 };

    // Progress sort requires task aggregation across matched projects
    if (sortBy === "progress") {
      const allMatched = await Project.find(filter)
        .populate("owner", USER_POPULATE_FIELDS)
        .populate("manager", USER_POPULATE_FIELDS)
        .populate("members", USER_POPULATE_FIELDS);

      const statsMap = await getProjectTaskStatsMap(
        allMatched.map((p) => p._id)
      );
      const dtos = allMatched
        .map((p) => toProjectDTO(p, statsMap.get(p._id.toString())))
        .sort((a, b) => b.progress - a.progress);

      const paginated = dtos.slice(skip, skip + limit);
      return {
        projects: paginated,
        pagination: buildPaginationMeta(page, limit, dtos.length),
      };
    }

    const [docs, total] = await Promise.all([
      Project.find(filter)
        .sort(sortSpec)
        .skip(skip)
        .limit(limit)
        .populate("owner", USER_POPULATE_FIELDS)
        .populate("manager", USER_POPULATE_FIELDS)
        .populate("members", USER_POPULATE_FIELDS),
      Project.countDocuments(filter),
    ]);

    const statsMap = await getProjectTaskStatsMap(docs.map((p) => p._id));
    const projects = docs.map((doc) =>
      toProjectDTO(doc, statsMap.get(doc._id.toString()))
    );

    return {
      projects,
      pagination: buildPaginationMeta(page, limit, total),
    };
  },

  async getProjectById(
    projectId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<
    ProjectDTO & { tasks: TaskDTO[]; recentActivities: ActivityDTO[] }
  > {
    assertValidObjectId(projectId, "Project");

    const rawProject = await Project.findById(projectId);
    if (!rawProject) {
      throw ApiError.notFound("Project not found");
    }

    if (authUser.role !== "admin" && !isUserInProject(rawProject, authUser.id)) {
      throw ApiError.forbidden("You do not have access to this project");
    }

    const [populated, statsMap, taskDocs, activityDocs] = await Promise.all([
      populateProject(rawProject._id),
      getProjectTaskStatsMap([rawProject._id]),
      Task.find({ project: rawProject._id })
        .sort({ dueDate: 1 })
        .populate("project", "name status")
        .populate("assignedTo", USER_POPULATE_FIELDS)
        .populate("createdBy", USER_POPULATE_FIELDS),
      Activity.find({ project: rawProject._id })
        .sort({ createdAt: -1 })
        .limit(20)
        .populate("actor", USER_POPULATE_FIELDS)
        .populate("project", "name status")
        .populate("task", "title"),
    ]);

    const taskIds = taskDocs.map((t) => t._id);
    const commentCounts =
      taskIds.length > 0
        ? await Comment.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
            { $match: { task: { $in: taskIds } } },
            { $group: { _id: "$task", count: { $sum: 1 } } },
          ])
        : [];
    const countMap = new Map(
      commentCounts.map((c) => [c._id.toString(), c.count])
    );

    const baseDto = toProjectDTO(
      populated!,
      statsMap.get(rawProject._id.toString())
    );

    return {
      ...baseDto,
      tasks: taskDocs.map((t) => toTaskDTO(t, countMap.get(t._id.toString()) ?? 0)),
      recentActivities: activityDocs.map(toActivityDTO),
    };
  },

  async updateProject(
    projectId: string,
    input: {
      name?: string;
      description?: string;
      startDate?: string;
      endDate?: string;
      status?: ProjectStatus;
      managerId?: string;
      memberIds?: string[];
    },
    authUser: { id: string; role: UserRole }
  ): Promise<ProjectDTO> {
    assertValidObjectId(projectId, "Project");

    const project = await Project.findById(projectId);
    if (!project) {
      throw ApiError.notFound("Project not found");
    }

    if (!canUserManageProject(project, authUser.id, authUser.role)) {
      throw ApiError.forbidden(
        "Only administrators or this project's manager/owner can update the project"
      );
    }

    const nextStart = input.startDate
      ? new Date(input.startDate)
      : project.startDate;
    const nextEnd = input.endDate ? new Date(input.endDate) : project.endDate;

    if (nextEnd.getTime() < nextStart.getTime()) {
      throw ApiError.badRequest(
        "Project deadline must be on or after the start date"
      );
    }

    const previousMemberIds = new Set(
      project.members.map((m) => m.toString())
    );

    if (input.name !== undefined) project.name = input.name;
    if (input.description !== undefined) project.description = input.description;
    if (input.status !== undefined) project.status = input.status;
    project.startDate = nextStart;
    project.endDate = nextEnd;

    let newlyAddedMembers: string[] = [];

    if (input.managerId !== undefined || input.memberIds !== undefined) {
      const targetManagerId = input.managerId ?? project.manager.toString();
      const targetMemberIds =
        input.memberIds ?? project.members.map((m) => m.toString());
      const combinedMembers = Array.from(
        new Set([
          project.owner.toString(),
          targetManagerId,
          ...targetMemberIds,
        ])
      );

      const { managerObjectId, memberObjectIds } = await validateProjectUsers(
        targetManagerId,
        combinedMembers
      );

      project.manager = managerObjectId;
      project.members = memberObjectIds;
      newlyAddedMembers = memberObjectIds
        .map((id) => id.toString())
        .filter((id) => !previousMemberIds.has(id) && id !== authUser.id);
    }

    await project.save();

    await recordActivity({
      actorId: authUser.id,
      action: "project_updated",
      description: `updated project "${project.name}"`,
      projectId: project._id.toString(),
    });

    await Promise.all(
      newlyAddedMembers.map((memberId) =>
        createNotification({
          recipientId: memberId,
          senderId: authUser.id,
          type: "project_member_added",
          title: "Added to Project",
          message: `You were added to project "${project.name}".`,
          relatedProjectId: project._id.toString(),
          actionUrl: `/projects/${project._id.toString()}`,
        })
      )
    );

    const [populated, statsMap] = await Promise.all([
      populateProject(project._id),
      getProjectTaskStatsMap([project._id]),
    ]);

    return toProjectDTO(populated!, statsMap.get(project._id.toString()));
  },

  async deleteProject(
    projectId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<void> {
    assertValidObjectId(projectId, "Project");

    const project = await Project.findById(projectId);
    if (!project) {
      throw ApiError.notFound("Project not found");
    }

    const isOwnerPM =
      authUser.role === "project_manager" &&
      project.owner.toString() === authUser.id;
    if (authUser.role !== "admin" && !isOwnerPM) {
      throw ApiError.forbidden(
        "Only administrators or the project owner can delete this project"
      );
    }

    const projectTasks = await Task.find({ project: project._id })
      .select("_id")
      .lean();
    const taskIds = projectTasks.map((t) => t._id);

    await Promise.all([
      taskIds.length > 0
        ? Comment.deleteMany({ task: { $in: taskIds } })
        : Promise.resolve(),
      taskIds.length > 0
        ? TaskAttachment.deleteMany({ task: { $in: taskIds } })
        : Promise.resolve(),
      Task.deleteMany({ project: project._id }),
      Activity.deleteMany({ project: project._id }),
    ]);

    const projectName = project.name;
    await project.deleteOne();

    await recordActivity({
      actorId: authUser.id,
      action: "project_deleted",
      description: `deleted project "${projectName}"`,
      metadata: {
        deletedProjectName: projectName,
        deletedTasksCount: taskIds.length,
      },
    });
  },

  async addProjectMembers(
    projectId: string,
    userIds: string[],
    authUser: { id: string; role: UserRole }
  ): Promise<ProjectDTO> {
    assertValidObjectId(projectId, "Project");
    for (const uid of userIds) {
      assertValidObjectId(uid, "User");
    }

    const project = await Project.findById(projectId);
    if (!project) {
      throw ApiError.notFound("Project not found");
    }

    if (!canUserManageProject(project, authUser.id, authUser.role)) {
      throw ApiError.forbidden(
        "You do not have permission to add members to this project"
      );
    }

    const validUsers = await User.find({
      _id: { $in: userIds },
      isActive: true,
    })
      .select("_id fullName")
      .lean();

    if (validUsers.length !== userIds.length) {
      throw ApiError.badRequest(
        "One or more specified users do not exist or are inactive"
      );
    }

    const existingSet = new Set(project.members.map((m) => m.toString()));
    const addedUserIds: string[] = [];

    for (const u of validUsers) {
      const uid = u._id.toString();
      if (!existingSet.has(uid)) {
        project.members.push(u._id);
        existingSet.add(uid);
        addedUserIds.push(uid);
      }
    }

    if (addedUserIds.length > 0) {
      await project.save();
      await recordActivity({
        actorId: authUser.id,
        action: "member_added",
        description: `added ${addedUserIds.length} member(s) to "${project.name}"`,
        projectId: project._id.toString(),
      });

      await Promise.all(
        addedUserIds.map((uid) =>
          createNotification({
            recipientId: uid,
            senderId: authUser.id,
            type: "project_member_added",
            title: "Added to Project",
            message: `You were added to project "${project.name}".`,
            relatedProjectId: project._id.toString(),
            actionUrl: `/projects/${project._id.toString()}`,
          })
        )
      );
    }

    const [populated, statsMap] = await Promise.all([
      populateProject(project._id),
      getProjectTaskStatsMap([project._id]),
    ]);

    return toProjectDTO(populated!, statsMap.get(project._id.toString()));
  },

  async removeProjectMember(
    projectId: string,
    memberId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<ProjectDTO> {
    assertValidObjectId(projectId, "Project");
    assertValidObjectId(memberId, "Member");

    const project = await Project.findById(projectId);
    if (!project) {
      throw ApiError.notFound("Project not found");
    }

    if (!canUserManageProject(project, authUser.id, authUser.role)) {
      throw ApiError.forbidden(
        "You do not have permission to remove members from this project"
      );
    }

    if (
      project.owner.toString() === memberId ||
      project.manager.toString() === memberId
    ) {
      throw ApiError.badRequest(
        "Cannot remove the project owner or manager from project members"
      );
    }

    project.members = project.members.filter((m) => m.toString() !== memberId);
    await project.save();

    await recordActivity({
      actorId: authUser.id,
      action: "member_removed",
      description: `removed a member from "${project.name}"`,
      projectId: project._id.toString(),
    });

    const [populated, statsMap] = await Promise.all([
      populateProject(project._id),
      getProjectTaskStatsMap([project._id]),
    ]);

    return toProjectDTO(populated!, statsMap.get(project._id.toString()));
  },
};
