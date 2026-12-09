import mongoose from "mongoose";
import { Project } from "../models/Project.model";
import { Task } from "../models/Task.model";
import type { UserRole } from "../types/auth.types";
import type { ActivityDTO, TaskDTO } from "../types/task.types";
import { toTaskDTO } from "../utils/dto";
import { activityService, getAccessibleProjectIds } from "./activity.service";
import { getTaskCommentCountsMap } from "./task.service";

const USER_POPULATE_FIELDS =
  "fullName email role avatarUrl jobTitle department bio phone timezone createdAt isActive lastLogin";

function computeChangePercent(current: number, previous: number): number | null {
  if (previous === 0 && current === 0) return null;
  if (previous === 0) return 100;
  return Math.round(((current - previous) / previous) * 100);
}

async function buildTaskScopeMatch(
  userId: string,
  role: UserRole
): Promise<Record<string, unknown>> {
  const accessibleProjectIds = await getAccessibleProjectIds(userId, role);
  if (accessibleProjectIds === null) return {};

  const objectIds = accessibleProjectIds.map(
    (id) => new mongoose.Types.ObjectId(id)
  );
  const userObjId = new mongoose.Types.ObjectId(userId);
  return {
    $or: [
      { project: { $in: objectIds } },
      { assignedTo: userObjId },
      { createdBy: userObjId },
    ],
  };
}

export const dashboardService = {
  async getStats(authUser: { id: string; role: UserRole }) {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    const sevenDaysAgo = new Date(startOfToday);
    sevenDaysAgo.setDate(startOfToday.getDate() - 7);
    const fourteenDaysAgo = new Date(startOfToday);
    fourteenDaysAgo.setDate(startOfToday.getDate() - 14);

    const projectFilter: Record<string, unknown> =
      authUser.role === "admin"
        ? {}
        : {
            $or: [
              { owner: new mongoose.Types.ObjectId(authUser.id) },
              { manager: new mongoose.Types.ObjectId(authUser.id) },
              { members: new mongoose.Types.ObjectId(authUser.id) },
            ],
          };

    const taskScopeMatch = await buildTaskScopeMatch(authUser.id, authUser.role);

    const [
      totalProjects,
      recentProjects,
      prevProjects,
      taskAgg,
      recentTasksAgg,
      prevTasksAgg,
    ] = await Promise.all([
      Project.countDocuments(projectFilter),
      Project.countDocuments({
        ...projectFilter,
        createdAt: { $gte: sevenDaysAgo },
      }),
      Project.countDocuments({
        ...projectFilter,
        createdAt: { $gte: fourteenDaysAgo, $lt: sevenDaysAgo },
      }),
      Task.aggregate<{
        totalTasks: number;
        pendingTasks: number;
        inProgressTasks: number;
        completedTasks: number;
        overdueTasks: number;
      }>([
        { $match: taskScopeMatch },
        {
          $group: {
            _id: null,
            totalTasks: { $sum: 1 },
            pendingTasks: {
              $sum: {
                $cond: [{ $in: ["$status", ["todo", "pending"]] }, 1, 0],
              },
            },
            inProgressTasks: {
              $sum: {
                $cond: [{ $eq: ["$status", "in_progress"] }, 1, 0],
              },
            },
            completedTasks: {
              $sum: {
                $cond: [{ $eq: ["$status", "completed"] }, 1, 0],
              },
            },
            overdueTasks: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $ne: ["$status", "completed"] },
                      { $lt: ["$dueDate", startOfToday] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
      Task.aggregate<{ created: number; completed: number }>([
        { $match: taskScopeMatch },
        {
          $group: {
            _id: null,
            created: {
              $sum: {
                $cond: [{ $gte: ["$createdAt", sevenDaysAgo] }, 1, 0],
              },
            },
            completed: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$status", "completed"] },
                      { $gte: ["$completedAt", sevenDaysAgo] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
      Task.aggregate<{ created: number; completed: number }>([
        { $match: taskScopeMatch },
        {
          $group: {
            _id: null,
            created: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gte: ["$createdAt", fourteenDaysAgo] },
                      { $lt: ["$createdAt", sevenDaysAgo] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            completed: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$status", "completed"] },
                      { $gte: ["$completedAt", fourteenDaysAgo] },
                      { $lt: ["$completedAt", sevenDaysAgo] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
    ]);

    const t = taskAgg[0] ?? {
      totalTasks: 0,
      pendingTasks: 0,
      inProgressTasks: 0,
      completedTasks: 0,
      overdueTasks: 0,
    };

    const rT = recentTasksAgg[0] ?? { created: 0, completed: 0 };
    const pT = prevTasksAgg[0] ?? { created: 0, completed: 0 };

    return {
      totalProjects: {
        value: totalProjects,
        changePercent: computeChangePercent(recentProjects, prevProjects),
      },
      totalTasks: {
        value: t.totalTasks,
        changePercent: computeChangePercent(rT.created, pT.created),
      },
      pendingTasks: {
        value: t.pendingTasks,
        changePercent: null,
      },
      inProgressTasks: {
        value: t.inProgressTasks,
        changePercent: null,
      },
      completedTasks: {
        value: t.completedTasks,
        changePercent: computeChangePercent(rT.completed, pT.completed),
      },
      overdueTasks: {
        value: t.overdueTasks,
        changePercent: null,
      },
    };
  },

  async getAnalytics(authUser: { id: string; role: UserRole }) {
    const taskScopeMatch = await buildTaskScopeMatch(authUser.id, authUser.role);
    const now = new Date();
    const startWindow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 6
    );

    const [
      statusCountsAgg,
      dailyCompletedAgg,
      dailyPendingCreatedAgg,
      monthlyAgg,
      projectStatsAgg,
    ] = await Promise.all([
      Task.aggregate<{ _id: string; count: number }>([
        { $match: taskScopeMatch },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      Task.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            ...taskScopeMatch,
            status: "completed",
            completedAt: { $gte: startWindow },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: { format: "%Y-%m-%d", date: "$completedAt" },
            },
            count: { $sum: 1 },
          },
        },
      ]),
      Task.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            ...taskScopeMatch,
            status: { $in: ["todo", "pending", "in_progress"] },
            createdAt: { $gte: startWindow },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: { format: "%Y-%m-%d", date: "$createdAt" },
            },
            count: { $sum: 1 },
          },
        },
      ]),
      Task.aggregate<{
        _id: string;
        total: number;
        completed: number;
      }>([
        { $match: taskScopeMatch },
        {
          $group: {
            _id: {
              $dateToString: { format: "%Y-%m", date: "$createdAt" },
            },
            total: { $sum: 1 },
            completed: {
              $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
            },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 6 },
      ]),
      Task.aggregate<{
        _id: mongoose.Types.ObjectId;
        totalTasks: number;
        completedTasks: number;
      }>([
        { $match: taskScopeMatch },
        {
          $group: {
            _id: "$project",
            totalTasks: { $sum: 1 },
            completedTasks: {
              $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
            },
          },
        },
        {
          $lookup: {
            from: "projects",
            localField: "_id",
            foreignField: "_id",
            as: "projectDoc",
          },
        },
        { $unwind: "$projectDoc" },
        { $limit: 10 },
      ]),
    ]);

    const statusMap = new Map(statusCountsAgg.map((s) => [s._id, s.count]));
    const completedMap = new Map(dailyCompletedAgg.map((d) => [d._id, d.count]));
    const pendingMap = new Map(
      dailyPendingCreatedAgg.map((d) => [d._id, d.count])
    );

    const completionOverview: Array<{
      date: string;
      label: string;
      completed: number;
      pending: number;
    }> = [];

    const weeklyProductivity: Array<{ day: string; completed: number }> = [];

    for (let i = 0; i < 7; i += 1) {
      const d = new Date(startWindow);
      d.setDate(startWindow.getDate() + i);
      const isoKey = d.toISOString().split("T")[0];
      const shortDay = new Intl.DateTimeFormat("en-US", {
        weekday: "short",
      }).format(d);
      const shortLabel = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
      }).format(d);

      const completedVal = completedMap.get(isoKey) ?? 0;
      const pendingVal = pendingMap.get(isoKey) ?? 0;

      completionOverview.push({
        date: isoKey,
        label: shortLabel,
        completed: completedVal,
        pending: pendingVal,
      });

      weeklyProductivity.push({
        day: shortDay,
        completed: completedVal,
      });
    }

    const pendingTotal =
      (statusMap.get("todo") ?? 0) + (statusMap.get("pending") ?? 0);
    const inProgressTotal = statusMap.get("in_progress") ?? 0;
    const completedTotal = statusMap.get("completed") ?? 0;

    const taskDistribution = [
      {
        name: "Pending",
        status: "pending" as const,
        value: pendingTotal,
        color: "#F59E0B",
      },
      {
        name: "In Progress",
        status: "in_progress" as const,
        value: inProgressTotal,
        color: "#0EA5E9",
      },
      {
        name: "Completed",
        status: "completed" as const,
        value: completedTotal,
        color: "#16A34A",
      },
    ];

    const projectCompletion = projectStatsAgg.map((row) => {
      const projectName =
        (row as unknown as { projectDoc?: { name?: string } }).projectDoc
          ?.name ?? "Project";
      return {
        projectId: row._id.toString(),
        projectName,
        totalTasks: row.totalTasks,
        completedTasks: row.completedTasks,
        completionRate:
          row.totalTasks > 0
            ? Math.round((row.completedTasks / row.totalTasks) * 100)
            : 0,
      };
    });

    return {
      completionOverview,
      taskDistribution,
      weeklyProductivity,
      monthlyStats: monthlyAgg.map((m) => ({
        month: m._id,
        total: m.total,
        completed: m.completed,
      })),
      projectCompletion,
    };
  },

  async getRecentActivities(
    authUser: { id: string; role: UserRole },
    limit = 15
  ): Promise<ActivityDTO[]> {
    return activityService.listActivities(authUser, limit);
  },

  async getMyAssignedTasks(authUser: {
    id: string;
    role: UserRole;
  }): Promise<TaskDTO[]> {
    const docs = await Task.find({ assignedTo: authUser.id })
      .sort({ dueDate: 1 })
      .limit(8)
      .populate("project", "name status")
      .populate("assignedTo", USER_POPULATE_FIELDS)
      .populate("createdBy", USER_POPULATE_FIELDS);

    const counts = await getTaskCommentCountsMap(docs.map((t) => t._id));
    return docs.map((t) => toTaskDTO(t, counts.get(t._id.toString()) ?? 0));
  },
};
