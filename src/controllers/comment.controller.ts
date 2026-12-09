import type { Request, Response } from "express";
import { commentService } from "../services/comment.service";
import { sendSuccess } from "../utils/ApiResponse";
import { asyncHandler } from "../utils/asyncHandler";

export const commentController = {
  listByTask: asyncHandler(async (req: Request, res: Response) => {
    const comments = await commentService.listByTask(
      req.params.taskId,
      req.authUser!
    );
    return sendSuccess(res, comments);
  }),

  create: asyncHandler(async (req: Request, res: Response) => {
    const comment = await commentService.createComment(
      req.params.taskId,
      req.body.content,
      req.authUser!
    );
    return sendSuccess(res, comment, {
      statusCode: 201,
      message: "Comment posted successfully",
    });
  }),

  update: asyncHandler(async (req: Request, res: Response) => {
    const comment = await commentService.updateComment(
      req.params.commentId,
      req.body.content,
      req.authUser!
    );
    return sendSuccess(res, comment, {
      message: "Comment updated successfully",
    });
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    await commentService.deleteComment(
      req.params.commentId,
      req.authUser!,
      req.params.taskId
    );
    return sendSuccess(res, null, {
      message: "Comment deleted successfully",
    });
  }),
};
