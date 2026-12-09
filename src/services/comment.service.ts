import mongoose from "mongoose";
import { Comment } from "../models/Comment.model";
import { Project } from "../models/Project.model";
import { Task } from "../models/Task.model";
import type { UserRole } from "../types/auth.types";
import type { CommentDTO } from "../types/task.types";
import { ApiError } from "../utils/ApiError";
import { toCommentDTO } from "../utils/dto";
import { assertValidObjectId } from "../utils/sanitize";
import { recordActivity } from "./activity.service";
import { createNotification } from "./notification.service";
import { assertTaskAccess } from "./task.service";

const USER_POPULATE_FIELDS =
  "fullName email role avatarUrl jobTitle department bio phone timezone createdAt isActive lastLogin";

export const commentService = {
  async listByTask(
    taskId: string,
    authUser: { id: string; role: UserRole }
  ): Promise<CommentDTO[]> {
    await assertTaskAccess(taskId, authUser);

    const docs = await Comment.find({ task: taskId })
      .sort({ createdAt: 1 })
      .populate("user", USER_POPULATE_FIELDS);

    return docs.map(toCommentDTO);
  },

  async createComment(
    taskId: string,
    content: string,
    authUser: { id: string; role: UserRole }
  ): Promise<CommentDTO> {
    const { task, project } = await assertTaskAccess(taskId, authUser);

    const comment = await Comment.create({
      task: new mongoose.Types.ObjectId(taskId),
      user: new mongoose.Types.ObjectId(authUser.id),
      content,
    });

    await recordActivity({
      actorId: authUser.id,
      action: "comment_added",
      description: `commented on "${task.title}"`,
      projectId: project._id.toString(),
      taskId: task._id.toString(),
    });

    const recipientSet = new Set<string>();
    if (task.assignedTo) recipientSet.add(task.assignedTo.toString());
    recipientSet.add(task.createdBy.toString());
    recipientSet.add(project.manager.toString());
    recipientSet.delete(authUser.id);

    await Promise.all(
      Array.from(recipientSet).map((recipientId) =>
        createNotification({
          recipientId,
          senderId: authUser.id,
          type: "task_comment",
          title: "New Task Comment",
          message: `New comment added on "${task.title}".`,
          relatedProjectId: project._id.toString(),
          relatedTaskId: task._id.toString(),
          actionUrl: `/tasks/${task._id.toString()}`,
        })
      )
    );

    const populated = await Comment.findById(comment._id).populate(
      "user",
      USER_POPULATE_FIELDS
    );
    return toCommentDTO(populated!);
  },

  async updateComment(
    commentId: string,
    content: string,
    authUser: { id: string; role: UserRole }
  ): Promise<CommentDTO> {
    assertValidObjectId(commentId, "Comment");

    const comment = await Comment.findById(commentId);
    if (!comment) {
      throw ApiError.notFound("Comment not found");
    }

    await assertTaskAccess(comment.task.toString(), authUser);

    if (comment.user.toString() !== authUser.id && authUser.role !== "admin") {
      throw ApiError.forbidden("You can only edit your own comments");
    }

    comment.content = content;
    await comment.save();

    const populated = await Comment.findById(comment._id).populate(
      "user",
      USER_POPULATE_FIELDS
    );
    return toCommentDTO(populated!);
  },

  async deleteComment(
    commentId: string,
    authUser: { id: string; role: UserRole },
    expectedTaskId?: string
  ): Promise<void> {
    assertValidObjectId(commentId, "Comment");
    if (expectedTaskId) {
      assertValidObjectId(expectedTaskId, "Task");
    }

    const comment = await Comment.findById(commentId);
    if (!comment) {
      throw ApiError.notFound("Comment not found");
    }

    if (expectedTaskId && comment.task.toString() !== expectedTaskId) {
      throw ApiError.notFound("Comment does not belong to this task");
    }

    const task = await Task.findById(comment.task).lean();
    const project = task ? await Project.findById(task.project).lean() : null;

    const isAuthor = comment.user.toString() === authUser.id;
    const isAdmin = authUser.role === "admin";
    const isProjectOwnerOrManager =
      authUser.role === "project_manager" &&
      project !== null &&
      (project.owner.toString() === authUser.id ||
        project.manager.toString() === authUser.id);

    if (!isAuthor && !isAdmin && !isProjectOwnerOrManager) {
      throw ApiError.forbidden("You do not have permission to delete this comment");
    }

    await comment.deleteOne();
  },
};
