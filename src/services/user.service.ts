import type mongoose from "mongoose";
import { Project } from "../models/Project.model";
import { Task } from "../models/Task.model";
import { User, type IUser } from "../models/User.model";
import type {
  SafeUserDTO,
  TeamMemberDTO,
  UserPreferences,
  UserRole,
} from "../types/auth.types";
import type { ProjectDTO } from "../types/project.types";
import type { TaskDTO } from "../types/task.types";
import { ApiError } from "../utils/ApiError";
import { toProjectDTO, toTaskDTO, toUserDTO } from "../utils/dto";
import {
  buildPaginationMeta,
  parsePagination,
  type PaginationMeta,
} from "../utils/pagination";
import { assertValidObjectId, escapeRegex } from "../utils/sanitize";
import { getAccessibleProjectIds } from "./activity.service";
import { getProjectTaskStatsMap } from "./project.service";
import { getTaskCommentCountsMap } from "./task.service";

const USER_POPULATE_FIELDS =
  "fullName email role avatarUrl jobTitle department bio phone timezone createdAt isActive lastLogin";

async function enrichUsersWithWorkload(
  users: IUser[]
): Promise<TeamMemberDTO[]> {
  if (users.length === 0) return [];
  const userIds = users.map((u) => u._id);

  const [projectCounts, taskCounts] = await Promise.all([
    Project.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      {
        $match: {
          $or: [
            { owner: { $in: userIds } },
            { manager: { $in: userIds } },
            { members: { $in: userIds } },
          ],
        },
      },
      {
        $project: {
          participants: {
            $setUnion: [["$owner", "$manager"], "$members"],
          },
        },
      },
      { $unwind: "$participants" },
      { $match: { participants: { $in: userIds } } },
      { $group: { _id: "$participants", count: { $sum: 1 } } },
    ]),
    Task.aggregate<{
      _id: mongoose.Types.ObjectId;
      activeTasks: number;
      completedTasks: number;
    }>([
      { $match: { assignedTo: { $in: userIds } } },
      {
        $group: {
          _id: "$assignedTo",
          activeTasks: {
            $sum: { $cond: [{ $ne: ["$status", "completed"] }, 1, 0] },
          },
          completedTasks: {
            $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
          },
        },
      },
    ]),
  ]);

  const projectMap = new Map(
    projectCounts.map((r) => [r._id.toString(), r.count])
  );
  const taskMap = new Map(taskCounts.map((r) => [r._id.toString(), r]));

  return users.map((user) => {
    const uid = user._id.toString();
    const tStats = taskMap.get(uid);
    return {
      ...toUserDTO(user),
      assignedProjectsCount: projectMap.get(uid) ?? 0,
      activeTasksCount: tStats?.activeTasks ?? 0,
      completedTasksCount: tStats?.completedTasks ?? 0,
    };
  });
}

export const userService = {
  async listUsers(query: {
    search?: unknown;
    role?: unknown;
    page?: unknown;
    limit?: unknown;
  }): Promise<{ users: TeamMemberDTO[]; pagination: PaginationMeta }> {
    const { page, limit, skip } = parsePagination(query, 50);
    const filter: Record<string, unknown> = { isActive: true };

    if (typeof query.search === "string" && query.search.trim().length > 0) {
      const regex = new RegExp(escapeRegex(query.search.trim()), "i");
      filter.$or = [{ fullName: regex }, { email: regex }];
    }

    if (
      typeof query.role === "string" &&
      query.role !== "all" &&
      query.role.trim().length > 0
    ) {
      filter.role = query.role.trim().toLowerCase();
    }

    const [docs, total] = await Promise.all([
      User.find(filter).sort({ fullName: 1 }).skip(skip).limit(limit),
      User.countDocuments(filter),
    ]);

    const enriched = await enrichUsersWithWorkload(docs);

    return {
      users: enriched,
      pagination: buildPaginationMeta(page, limit, total),
    };
  },

  async getUserById(
    targetUserId: string,
    requesterRole?: UserRole
  ): Promise<TeamMemberDTO> {
    assertValidObjectId(targetUserId, "User");

    const user = await User.findById(targetUserId);
    if (!user || (!user.isActive && requesterRole !== "admin")) {
      throw ApiError.notFound("User not found");
    }

    const [enriched] = await enrichUsersWithWorkload([user]);
    return enriched;
  },

  async getMemberTasks(
    targetUserId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<TaskDTO[]> {
    assertValidObjectId(targetUserId, "User");

    const targetUser = await User.findById(targetUserId).select("_id").lean();
    if (!targetUser) {
      throw ApiError.notFound("User not found");
    }

    const filter: Record<string, unknown> = { assignedTo: targetUserId };

    if (authUser.role !== "admin" && authUser.id !== targetUserId) {
      const accessibleProjectIds = await getAccessibleProjectIds(
        authUser.id,
        authUser.role
      );
      filter.project = { $in: accessibleProjectIds ?? [] };
    }

    const docs = await Task.find(filter)
      .sort({ dueDate: 1 })
      .populate("project", "name status")
      .populate("assignedTo", USER_POPULATE_FIELDS)
      .populate("createdBy", USER_POPULATE_FIELDS);

    const counts = await getTaskCommentCountsMap(docs.map((t) => t._id));
    return docs.map((t) => toTaskDTO(t, counts.get(t._id.toString()) ?? 0));
  },

  async getMemberProjects(
    targetUserId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<ProjectDTO[]> {
    assertValidObjectId(targetUserId, "User");

    const targetUser = await User.findById(targetUserId).select("_id").lean();
    if (!targetUser) {
      throw ApiError.notFound("User not found");
    }

    const filter: Record<string, unknown> = {
      $or: [
        { owner: targetUserId },
        { manager: targetUserId },
        { members: targetUserId },
      ],
    };

    if (authUser.role !== "admin" && authUser.id !== targetUserId) {
      const accessibleProjectIds = await getAccessibleProjectIds(
        authUser.id,
        authUser.role
      );
      filter._id = { $in: accessibleProjectIds ?? [] };
    }

    const docs = await Project.find(filter)
      .sort({ createdAt: -1 })
      .populate("owner", USER_POPULATE_FIELDS)
      .populate("manager", USER_POPULATE_FIELDS)
      .populate("members", USER_POPULATE_FIELDS);

    const statsMap = await getProjectTaskStatsMap(docs.map((p) => p._id));
    return docs.map((p) => toProjectDTO(p, statsMap.get(p._id.toString())));
  },

  async getProfile(userId: string): Promise<SafeUserDTO> {
    const user = await User.findById(userId);
    if (!user) {
      throw ApiError.notFound("User not found");
    }
    return toUserDTO(user);
  },

  async updateProfile(
    userId: string,
    input: {
      fullName?: string;
      jobTitle?: string;
      department?: string;
      phone?: string;
      bio?: string;
      timezone?: string;
      avatarUrl?: string | null;
    }
  ): Promise<SafeUserDTO> {
    const user = await User.findById(userId);
    if (!user) {
      throw ApiError.notFound("User not found");
    }

    if (input.fullName !== undefined) user.fullName = input.fullName;
    if (input.jobTitle !== undefined) user.jobTitle = input.jobTitle;
    if (input.department !== undefined) user.department = input.department;
    if (input.phone !== undefined) user.phone = input.phone;
    if (input.bio !== undefined) user.bio = input.bio;
    if (input.timezone !== undefined) user.timezone = input.timezone;
    if (input.avatarUrl !== undefined) user.avatarUrl = input.avatarUrl;

    await user.save();
    return toUserDTO(user);
  },

  async updateAvatarDataUrl(
    userId: string,
    avatarUrl: string
  ): Promise<{ avatarUrl: string }> {
    const user = await User.findByIdAndUpdate(
      userId,
      { $set: { avatarUrl } },
      { new: true }
    );
    if (!user) {
      throw ApiError.notFound("User not found");
    }
    return { avatarUrl: user.avatarUrl ?? avatarUrl };
  },

  async getPreferences(userId: string): Promise<UserPreferences> {
    const user = await User.findById(userId).lean();
    if (!user) {
      throw ApiError.notFound("User not found");
    }
    return user.preferences;
  },

  async updatePreferences(
    userId: string,
    input: {
      theme?: "light" | "dark" | "system";
      compactMode?: boolean;
      language?: string;
      timezone?: string;
      notifications?: Partial<UserPreferences["notifications"]>;
    }
  ): Promise<UserPreferences> {
    const user = await User.findById(userId);
    if (!user) {
      throw ApiError.notFound("User not found");
    }

    if (input.theme !== undefined) user.preferences.theme = input.theme;
    if (input.compactMode !== undefined) {
      user.preferences.compactMode = input.compactMode;
    }
    if (input.language !== undefined) {
      user.preferences.language = input.language;
    }
    if (input.timezone !== undefined) {
      user.preferences.timezone = input.timezone;
    }
    if (input.notifications) {
      user.preferences.notifications = {
        ...user.preferences.notifications,
        ...input.notifications,
      };
    }

    await user.save();
    return user.preferences;
  },

  async adminUpdateRole(
    targetUserId: string,
    role: UserRole,
    actorId: string
  ): Promise<SafeUserDTO> {
    assertValidObjectId(targetUserId, "User");

    if (targetUserId === actorId) {
      throw ApiError.badRequest("Administrators cannot modify their own role");
    }

    const user = await User.findByIdAndUpdate(
      targetUserId,
      { $set: { role } },
      { new: true }
    );
    if (!user) {
      throw ApiError.notFound("User not found");
    }
    return toUserDTO(user);
  },

  async adminUpdateStatus(
    targetUserId: string,
    isActive: boolean,
    actorId: string
  ): Promise<SafeUserDTO> {
    assertValidObjectId(targetUserId, "User");

    if (targetUserId === actorId && !isActive) {
      throw ApiError.badRequest(
        "Administrators cannot deactivate their own account"
      );
    }

    const user = await User.findByIdAndUpdate(
      targetUserId,
      {
        $set: {
          isActive,
          ...(isActive ? {} : { refreshTokenHash: null }),
        },
      },
      { new: true }
    );
    if (!user) {
      throw ApiError.notFound("User not found");
    }
    return toUserDTO(user);
  },
};
