import mongoose from "mongoose";
import { Activity } from "../models/Activity.model";
import { Comment } from "../models/Comment.model";
import { Project, type IProject } from "../models/Project.model";
import { Task, type ITask } from "../models/Task.model";
import { TaskAttachment } from "../models/TaskAttachment.model";
import { User } from "../models/User.model";
import type { UserRole } from "../types/auth.types";
import type {
  ActivityDTO,
  CommentDTO,
  TaskAttachmentDTO,
  TaskDTO,
  TaskPriority,
  TaskStatus,
} from "../types/task.types";
import { ApiError } from "../utils/ApiError";
import {
  toActivityDTO,
  toCommentDTO,
  toTaskAttachmentDTO,
  toTaskDTO,
} from "../utils/dto";
import {
  buildPaginationMeta,
  parsePagination,
  type PaginationMeta,
} from "../utils/pagination";
import { assertValidObjectId, escapeRegex } from "../utils/sanitize";
import { getAccessibleProjectIds, recordActivity } from "./activity.service";
import { createNotification } from "./notification.service";
import { canUserManageProject, isUserInProject } from "./project.service";

const USER_POPULATE_FIELDS =
  "fullName email role avatarUrl jobTitle department bio phone timezone createdAt isActive lastLogin";

const PRIORITY_WEIGHTS: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export async function getTaskCommentCountsMap(
  taskIds: mongoose.Types.ObjectId[]
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (taskIds.length === 0) return map;

  const rows = await Comment.aggregate<{
    _id: mongoose.Types.ObjectId;
    count: number;
  }>([
    { $match: { task: { $in: taskIds } } },
    { $group: { _id: "$task", count: { $sum: 1 } } },
  ]);

  for (const row of rows) {
    map.set(row._id.toString(), row.count);
  }
  return map;
}

async function populateTask(taskId: mongoose.Types.ObjectId | string) {
  return Task.findById(taskId)
    .populate("project", "name status")
    .populate("assignedTo", USER_POPULATE_FIELDS)
    .populate("createdBy", USER_POPULATE_FIELDS);
}

export async function assertTaskAccess(
  taskId: string,
  authUser: { id: string; role: UserRole }
): Promise<{ task: ITask; project: IProject }> {
  assertValidObjectId(taskId, "Task");

  const task = await Task.findById(taskId);
  if (!task) {
    throw ApiError.notFound("Task not found");
  }

  const project = await Project.findById(task.project);
  if (!project) {
    throw ApiError.notFound("Associated project not found");
  }

  if (authUser.role !== "admin") {
    const allowed =
      isUserInProject(project, authUser.id) ||
      task.assignedTo?.toString() === authUser.id ||
      task.createdBy.toString() === authUser.id;
    if (!allowed) {
      throw ApiError.forbidden("You do not have access to this task");
    }
  }

  return { task, project };
}

function assertTaskEditPermission(
  task: ITask,
  project: IProject,
  authUser: { id: string; role: UserRole }
): void {
  if (authUser.role === "admin") return;

  if (authUser.role === "project_manager") {
    if (isUserInProject(project, authUser.id)) return;
    throw ApiError.forbidden("You do not have permission to update this task");
  }

  // Team members may update tasks assigned to them or created by them within their project
  const isOwnerOrAssignee =
    task.assignedTo?.toString() === authUser.id ||
    task.createdBy.toString() === authUser.id;
  if (!isOwnerOrAssignee || !isUserInProject(project, authUser.id)) {
    throw ApiError.forbidden(
      "You can only update tasks assigned to you or created by you"
    );
  }
}

async function validateAssigneeInProject(
  project: IProject,
  assigneeId: string
): Promise<mongoose.Types.ObjectId> {
  assertValidObjectId(assigneeId, "Assigned user");

  const assignee = await User.findById(assigneeId)
    .select("_id isActive fullName")
    .lean();
  if (!assignee || !assignee.isActive) {
    throw ApiError.badRequest(
      "Assigned user does not exist or is inactive"
    );
  }

  if (!isUserInProject(project, assigneeId)) {
    throw ApiError.badRequest(
      "Assigned user must be a member of the target project"
    );
  }

  return assignee._id;
}

function buildDeadlineFilter(deadline: string): Record<string, unknown> {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );
  const endOfToday = new Date(startOfToday);
  endOfToday.setHours(23, 59, 59, 999);

  const endOfWeek = new Date(startOfToday);
  endOfWeek.setDate(startOfToday.getDate() + 7);
  endOfWeek.setHours(23, 59, 59, 999);

  if (deadline === "overdue") {
    return {
      dueDate: { $lt: startOfToday },
      status: { $ne: "completed" },
    };
  }
  if (deadline === "today") {
    return {
      dueDate: { $gte: startOfToday, $lte: endOfToday },
    };
  }
  if (deadline === "this_week") {
    return {
      dueDate: { $gte: startOfToday, $lte: endOfWeek },
      status: { $ne: "completed" },
    };
  }
  if (deadline === "upcoming") {
    return {
      dueDate: { $gte: startOfToday },
      status: { $ne: "completed" },
    };
  }
  return {};
}

export const taskService = {
  async createTask(
    input: {
      title: string;
      description: string;
      projectId: string;
      assigneeId: string | null;
      priority: TaskPriority;
      status: TaskStatus;
      startDate: string | null;
      dueDate: string;
    },
    authUser: { id: string; role: UserRole }
  ): Promise<TaskDTO> {
    assertValidObjectId(input.projectId, "Project");

    const project = await Project.findById(input.projectId);
    if (!project) {
      throw ApiError.notFound("Target project not found");
    }

    if (authUser.role !== "admin" && !isUserInProject(project, authUser.id)) {
      throw ApiError.forbidden(
        "You must belong to this project to create tasks in it"
      );
    }

    let assigneeObjectId: mongoose.Types.ObjectId | null = null;
    if (input.assigneeId) {
      if (
        authUser.role === "team_member" &&
        input.assigneeId !== authUser.id
      ) {
        throw ApiError.forbidden(
          "Team members cannot assign tasks to other users"
        );
      }
      assigneeObjectId = await validateAssigneeInProject(
        project,
        input.assigneeId
      );
    }

    const task = await Task.create({
      title: input.title,
      description: input.description,
      project: project._id,
      assignedTo: assigneeObjectId,
      createdBy: new mongoose.Types.ObjectId(authUser.id),
      priority: input.priority,
      status: input.status,
      startDate: input.startDate ? new Date(input.startDate) : null,
      dueDate: new Date(input.dueDate),
      completedAt: input.status === "completed" ? new Date() : null,
    });

    await recordActivity({
      actorId: authUser.id,
      action: "task_created",
      description: `created task "${task.title}"`,
      projectId: project._id.toString(),
      taskId: task._id.toString(),
    });

    if (assigneeObjectId) {
      await recordActivity({
        actorId: authUser.id,
        action: "task_assigned",
        description: `assigned task "${task.title}"`,
        projectId: project._id.toString(),
        taskId: task._id.toString(),
        metadata: { assigneeId: assigneeObjectId.toString() },
      });

      await createNotification({
        recipientId: assigneeObjectId.toString(),
        senderId: authUser.id,
        type: "task_assigned",
        title: "New Task Assigned",
        message: `You were assigned "${task.title}" in ${project.name}.`,
        relatedProjectId: project._id.toString(),
        relatedTaskId: task._id.toString(),
        actionUrl: `/tasks/${task._id.toString()}`,
      });
    }

    const populated = await populateTask(task._id);
    return toTaskDTO(populated!, 0);
  },

  async listTasks(
    query: {
      search?: unknown;
      projectId?: unknown;
      project?: unknown;
      status?: unknown;
      priority?: unknown;
      assigneeId?: unknown;
      assignedTo?: unknown;
      deadline?: unknown;
      dueDate?: unknown;
      startDate?: unknown;
      endDate?: unknown;
      sortBy?: unknown;
      sortOrder?: unknown;
      page?: unknown;
      limit?: unknown;
    },
    authUser: { id: string; role: UserRole },
    forceMyTasks = false
  ): Promise<{ tasks: TaskDTO[]; pagination: PaginationMeta }> {
    const { page, limit, skip } = parsePagination(query, 20);
    const filter: Record<string, unknown> = {};

    const accessibleProjectIds = await getAccessibleProjectIds(
      authUser.id,
      authUser.role
    );

    if (accessibleProjectIds !== null) {
      filter.$or = [
        { project: { $in: accessibleProjectIds } },
        { assignedTo: authUser.id },
        { createdBy: authUser.id },
      ];
    }

    const rawProjectId =
      typeof query.projectId === "string"
        ? query.projectId
        : typeof query.project === "string"
          ? query.project
          : undefined;

    if (rawProjectId && rawProjectId !== "all") {
      assertValidObjectId(rawProjectId, "Project");
      filter.project = rawProjectId;
    }

    if (forceMyTasks) {
      filter.assignedTo = authUser.id;
    } else {
      const rawAssignee =
        typeof query.assigneeId === "string"
          ? query.assigneeId
          : typeof query.assignedTo === "string"
            ? query.assignedTo
            : undefined;
      if (rawAssignee && rawAssignee !== "all") {
        assertValidObjectId(rawAssignee, "Assignee");
        filter.assignedTo = rawAssignee;
      }
    }

    if (
      typeof query.status === "string" &&
      query.status !== "all" &&
      query.status.trim().length > 0
    ) {
      filter.status = query.status.trim().toLowerCase();
    }

    if (
      typeof query.priority === "string" &&
      query.priority !== "all" &&
      query.priority.trim().length > 0
    ) {
      filter.priority = query.priority.trim().toLowerCase();
    }

    const andConditions: Array<Record<string, unknown>> = [];

    if (typeof query.search === "string" && query.search.trim().length > 0) {
      const regex = new RegExp(escapeRegex(query.search.trim()), "i");
      andConditions.push({ $or: [{ title: regex }, { description: regex }] });
    }

    if (typeof query.deadline === "string" && query.deadline !== "all") {
      const deadlineClause = buildDeadlineFilter(query.deadline);
      if (Object.keys(deadlineClause).length > 0) {
        andConditions.push(deadlineClause);
      }
    }

    if (typeof query.dueDate === "string" && query.dueDate.trim().length > 0) {
      const target = new Date(query.dueDate);
      if (!Number.isNaN(target.getTime())) {
        const start = new Date(
          target.getFullYear(),
          target.getMonth(),
          target.getDate()
        );
        const end = new Date(start);
        end.setHours(23, 59, 59, 999);
        andConditions.push({ dueDate: { $gte: start, $lte: end } });
      }
    }

    const rangeQuery: Record<string, Date> = {};
    if (typeof query.startDate === "string" && query.startDate.trim()) {
      const s = new Date(query.startDate);
      if (!Number.isNaN(s.getTime())) {
        s.setHours(0, 0, 0, 0);
        rangeQuery.$gte = s;
      }
    }
    if (typeof query.endDate === "string" && query.endDate.trim()) {
      const e = new Date(query.endDate);
      if (!Number.isNaN(e.getTime())) {
        e.setHours(23, 59, 59, 999);
        rangeQuery.$lte = e;
      }
    }
    if (Object.keys(rangeQuery).length > 0) {
      andConditions.push({ dueDate: rangeQuery });
    }

    if (andConditions.length > 0) {
      filter.$and = andConditions;
    }

    const sortBy = typeof query.sortBy === "string" ? query.sortBy : "dueDate";
    const sortDir: 1 | -1 = query.sortOrder === "desc" ? -1 : 1;

    if (sortBy === "priority") {
      const allMatched = await Task.find(filter)
        .populate("project", "name status")
        .populate("assignedTo", USER_POPULATE_FIELDS)
        .populate("createdBy", USER_POPULATE_FIELDS);

      const sorted = allMatched.sort((a, b) => {
        const diff = PRIORITY_WEIGHTS[b.priority] - PRIORITY_WEIGHTS[a.priority];
        return sortDir === 1 ? diff : -diff;
      });
      const sliced = sorted.slice(skip, skip + limit);
      const counts = await getTaskCommentCountsMap(sliced.map((t) => t._id));
      return {
        tasks: sliced.map((t) => toTaskDTO(t, counts.get(t._id.toString()) ?? 0)),
        pagination: buildPaginationMeta(page, limit, sorted.length),
      };
    }

    let sortSpec: Record<string, 1 | -1> = { dueDate: sortDir };
    if (sortBy === "newest") sortSpec = { createdAt: -1 };
    if (sortBy === "title") sortSpec = { title: sortDir };

    const [docs, total] = await Promise.all([
      Task.find(filter)
        .sort(sortSpec)
        .skip(skip)
        .limit(limit)
        .populate("project", "name status")
        .populate("assignedTo", USER_POPULATE_FIELDS)
        .populate("createdBy", USER_POPULATE_FIELDS),
      Task.countDocuments(filter),
    ]);

    const counts = await getTaskCommentCountsMap(docs.map((t) => t._id));
    return {
      tasks: docs.map((doc) =>
        toTaskDTO(doc, counts.get(doc._id.toString()) ?? 0)
      ),
      pagination: buildPaginationMeta(page, limit, total),
    };
  },

  async getTasksByProject(
    projectId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<TaskDTO[]> {
    assertValidObjectId(projectId, "Project");

    const project = await Project.findById(projectId);
    if (!project) {
      throw ApiError.notFound("Project not found");
    }

    if (authUser.role !== "admin" && !isUserInProject(project, authUser.id)) {
      throw ApiError.forbidden("You do not have access to this project");
    }

    const docs = await Task.find({ project: projectId })
      .sort({ dueDate: 1 })
      .populate("project", "name status")
      .populate("assignedTo", USER_POPULATE_FIELDS)
      .populate("createdBy", USER_POPULATE_FIELDS);

    const counts = await getTaskCommentCountsMap(docs.map((t) => t._id));
    return docs.map((t) => toTaskDTO(t, counts.get(t._id.toString()) ?? 0));
  },

  async getTaskById(
    taskId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<
    TaskDTO & {
      comments: CommentDTO[];
      activities: ActivityDTO[];
      attachments: TaskAttachmentDTO[];
    }
  > {
    await assertTaskAccess(taskId, authUser);

    const [populated, commentDocs, activityDocs, attachmentDocs] =
      await Promise.all([
        populateTask(taskId),
        Comment.find({ task: taskId })
          .sort({ createdAt: 1 })
          .populate("user", USER_POPULATE_FIELDS),
        Activity.find({ task: taskId })
          .sort({ createdAt: -1 })
          .populate("actor", USER_POPULATE_FIELDS)
          .populate("project", "name status")
          .populate("task", "title"),
        TaskAttachment.find({ task: taskId })
          .sort({ createdAt: -1 })
          .populate("uploadedBy", USER_POPULATE_FIELDS),
      ]);

    const baseDto = toTaskDTO(populated!, commentDocs.length);
    return {
      ...baseDto,
      comments: commentDocs.map(toCommentDTO),
      activities: activityDocs.map(toActivityDTO),
      attachments: attachmentDocs.map(toTaskAttachmentDTO),
    };
  },

  async updateTask(
    taskId: string,
    input: {
      title?: string;
      description?: string;
      projectId?: string;
      assigneeId?: string | null;
      priority?: TaskPriority;
      status?: TaskStatus;
      startDate?: string | null;
      dueDate?: string;
    },
    authUser: { id: string; role: UserRole }
  ): Promise<TaskDTO> {
    const { task, project } = await assertTaskAccess(taskId, authUser);
    assertTaskEditPermission(task, project, authUser);

    if (
      authUser.role === "team_member" &&
      (input.assigneeId !== undefined || input.projectId !== undefined)
    ) {
      throw ApiError.forbidden(
        "Team members cannot reassign tasks or move tasks between projects"
      );
    }

    let targetProject = project;
    if (input.projectId && input.projectId !== project._id.toString()) {
      assertValidObjectId(input.projectId, "Project");
      const newProject = await Project.findById(input.projectId);
      if (!newProject) {
        throw ApiError.notFound("Target project not found");
      }
      if (
        authUser.role !== "admin" &&
        !isUserInProject(newProject, authUser.id)
      ) {
        throw ApiError.forbidden("You do not belong to the target project");
      }
      task.project = newProject._id;
      targetProject = newProject;
    }

    const previousAssignee = task.assignedTo?.toString() ?? null;
    const previousStatus = task.status;
    const previousPriority = task.priority;
    const previousDueDate = task.dueDate.toISOString();

    if (input.assigneeId !== undefined) {
      if (input.assigneeId === null || input.assigneeId === "") {
        task.assignedTo = null;
      } else {
        task.assignedTo = await validateAssigneeInProject(
          targetProject,
          input.assigneeId
        );
      }
    }

    const nextStart =
      input.startDate !== undefined
        ? input.startDate
          ? new Date(input.startDate)
          : null
        : task.startDate;
    const nextDue =
      input.dueDate !== undefined ? new Date(input.dueDate) : task.dueDate;

    if (nextStart && nextDue.getTime() < nextStart.getTime()) {
      throw ApiError.badRequest(
        "Due date must be on or after the start date"
      );
    }

    if (input.title !== undefined) task.title = input.title;
    if (input.description !== undefined) task.description = input.description;
    if (input.priority !== undefined) task.priority = input.priority;
    task.startDate = nextStart;
    task.dueDate = nextDue;

    if (input.status !== undefined && input.status !== previousStatus) {
      task.status = input.status;
      task.completedAt = input.status === "completed" ? new Date() : null;
    }

    await task.save();

    // Record granular activity events
    const nextAssignee = task.assignedTo?.toString() ?? null;
    if (nextAssignee && nextAssignee !== previousAssignee) {
      await recordActivity({
        actorId: authUser.id,
        action: "task_assigned",
        description: `assigned task "${task.title}"`,
        projectId: targetProject._id.toString(),
        taskId: task._id.toString(),
        metadata: { assigneeId: nextAssignee },
      });

      await createNotification({
        recipientId: nextAssignee,
        senderId: authUser.id,
        type: "task_assigned",
        title: "Task Assigned",
        message: `You were assigned "${task.title}" in ${targetProject.name}.`,
        relatedProjectId: targetProject._id.toString(),
        relatedTaskId: task._id.toString(),
        actionUrl: `/tasks/${task._id.toString()}`,
      });
    }

    if (input.status !== undefined && input.status !== previousStatus) {
      const isCompleted = input.status === "completed";
      await recordActivity({
        actorId: authUser.id,
        action: isCompleted ? "task_completed" : "status_updated",
        description: isCompleted
          ? `completed task "${task.title}"`
          : `changed status of "${task.title}" from ${previousStatus} to ${input.status}`,
        projectId: targetProject._id.toString(),
        taskId: task._id.toString(),
      });

      if (isCompleted && task.createdBy.toString() !== authUser.id) {
        await createNotification({
          recipientId: task.createdBy.toString(),
          senderId: authUser.id,
          type: "task_completed",
          title: "Task Completed",
          message: `"${task.title}" was marked as completed.`,
          relatedProjectId: targetProject._id.toString(),
          relatedTaskId: task._id.toString(),
          actionUrl: `/tasks/${task._id.toString()}`,
        });
      }
    }

    if (input.priority !== undefined && input.priority !== previousPriority) {
      await recordActivity({
        actorId: authUser.id,
        action: "priority_changed",
        description: `changed priority of "${task.title}" to ${input.priority}`,
        projectId: targetProject._id.toString(),
        taskId: task._id.toString(),
      });
    }

    if (input.dueDate !== undefined && nextDue.toISOString() !== previousDueDate) {
      await recordActivity({
        actorId: authUser.id,
        action: "deadline_modified",
        description: `updated the deadline for "${task.title}"`,
        projectId: targetProject._id.toString(),
        taskId: task._id.toString(),
      });
    }

    const [populated, counts] = await Promise.all([
      populateTask(task._id),
      getTaskCommentCountsMap([task._id]),
    ]);
    return toTaskDTO(populated!, counts.get(task._id.toString()) ?? 0);
  },

  async updateTaskStatus(
    taskId: string,
    status: TaskStatus,
    authUser: { id: string; role: UserRole }
  ): Promise<TaskDTO> {
    return this.updateTask(taskId, { status }, authUser);
  },

  async deleteTask(
    taskId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<void> {
    const { task, project } = await assertTaskAccess(taskId, authUser);

    const canDelete =
      authUser.role === "admin" ||
      (authUser.role === "project_manager" &&
        canUserManageProject(project, authUser.id, authUser.role));

    if (!canDelete) {
      throw ApiError.forbidden(
        "Only administrators or project managers owning/managing this project can delete tasks"
      );
    }

    await Promise.all([
      Comment.deleteMany({ task: task._id }),
      TaskAttachment.deleteMany({ task: task._id }),
      Activity.deleteMany({ task: task._id }),
    ]);

    const taskTitle = task.title;
    await task.deleteOne();

    await recordActivity({
      actorId: authUser.id,
      action: "task_updated",
      description: `deleted task "${taskTitle}"`,
      projectId: project._id.toString(),
      metadata: { deletedTaskTitle: taskTitle },
    });
  },

  async listAttachments(
    taskId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<TaskAttachmentDTO[]> {
    await assertTaskAccess(taskId, authUser);

    const docs = await TaskAttachment.find({ task: taskId })
      .sort({ createdAt: -1 })
      .populate("uploadedBy", USER_POPULATE_FIELDS);

    return docs.map(toTaskAttachmentDTO);
  },

  async uploadAttachment(
    taskId: string,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
    authUser: { id: string; role: UserRole }
  ): Promise<TaskAttachmentDTO> {
    const { task, project } = await assertTaskAccess(taskId, authUser);
    assertTaskEditPermission(task, project, authUser);

    const safeName = file.originalname
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 200);

    const attachment = await TaskAttachment.create({
      task: task._id,
      filename: safeName || "attachment",
      mimeType: file.mimetype,
      size: file.size,
      data: file.buffer,
      uploadedBy: new mongoose.Types.ObjectId(authUser.id),
    });

    await recordActivity({
      actorId: authUser.id,
      action: "task_updated",
      description: `attached "${attachment.filename}" to "${task.title}"`,
      projectId: project._id.toString(),
      taskId: task._id.toString(),
    });

    const populated = await TaskAttachment.findById(attachment._id).populate(
      "uploadedBy",
      USER_POPULATE_FIELDS
    );
    return toTaskAttachmentDTO(populated!);
  },

  async downloadAttachment(
    taskId: string,
    attachmentId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<{ filename: string; mimeType: string; data: Buffer }> {
    await assertTaskAccess(taskId, authUser);
    assertValidObjectId(attachmentId, "Attachment");

    const doc = await TaskAttachment.findOne({
      _id: attachmentId,
      task: taskId,
    }).select("+data");

    if (!doc) {
      throw ApiError.notFound("Attachment not found");
    }

    return {
      filename: doc.filename,
      mimeType: doc.mimeType,
      data: doc.data,
    };
  },

  async deleteAttachment(
    taskId: string,
    attachmentId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<void> {
    const { project } = await assertTaskAccess(taskId, authUser);
    assertValidObjectId(attachmentId, "Attachment");

    const doc = await TaskAttachment.findOne({
      _id: attachmentId,
      task: taskId,
    });
    if (!doc) {
      throw ApiError.notFound("Attachment not found");
    }

    const isUploader = doc.uploadedBy.toString() === authUser.id;
    const isAdminOrManager =
      authUser.role === "admin" ||
      (authUser.role === "project_manager" &&
        canUserManageProject(project, authUser.id, authUser.role));

    if (!isUploader && !isAdminOrManager) {
      throw ApiError.forbidden(
        "You do not have permission to delete this attachment"
      );
    }

    await doc.deleteOne();
  },
};
