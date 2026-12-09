import type { Request, Response } from "express";
import { userService } from "../services/user.service";
import { ApiError } from "../utils/ApiError";
import { sendSuccess } from "../utils/ApiResponse";
import { asyncHandler } from "../utils/asyncHandler";
import { isSafeAvatarUrl } from "../validators/user.validator";

export const userController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const { users, pagination } = await userService.listUsers(req.query);
    return sendSuccess(res, users, { pagination });
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    const user = await userService.getUserById(
      req.params.id,
      req.authUser?.role
    );
    return sendSuccess(res, user);
  }),

  getMemberTasks: asyncHandler(async (req: Request, res: Response) => {
    const tasks = await userService.getMemberTasks(
      req.params.id,
      req.authUser!
    );
    return sendSuccess(res, tasks);
  }),

  getMemberProjects: asyncHandler(async (req: Request, res: Response) => {
    const projects = await userService.getMemberProjects(
      req.params.id,
      req.authUser!
    );
    return sendSuccess(res, projects);
  }),

  getProfile: asyncHandler(async (req: Request, res: Response) => {
    const profile = await userService.getProfile(req.authUser!.id);
    return sendSuccess(res, profile);
  }),

  updateProfile: asyncHandler(async (req: Request, res: Response) => {
    const profile = await userService.updateProfile(req.authUser!.id, req.body);
    return sendSuccess(res, profile, {
      message: "Profile updated successfully",
    });
  }),

  uploadAvatar: asyncHandler(async (req: Request, res: Response) => {
    if (req.file) {
      const base64 = req.file.buffer.toString("base64");
      const dataUrl = `data:${req.file.mimetype};base64,${base64}`;
      const result = await userService.updateAvatarDataUrl(
        req.authUser!.id,
        dataUrl
      );
      return sendSuccess(res, result, {
        message: "Profile avatar updated successfully",
      });
    }

    if (typeof req.body?.avatarUrl === "string" && req.body.avatarUrl.trim()) {
      const candidateUrl = req.body.avatarUrl.trim();
      if (!isSafeAvatarUrl(candidateUrl)) {
        throw ApiError.badRequest(
          "Avatar URL must use http(s) or a valid image data URI"
        );
      }
      const result = await userService.updateAvatarDataUrl(
        req.authUser!.id,
        candidateUrl
      );
      return sendSuccess(res, result, {
        message: "Profile avatar updated successfully",
      });
    }

    throw ApiError.badRequest("Please provide an avatar image file or URL");
  }),

  getPreferences: asyncHandler(async (req: Request, res: Response) => {
    const preferences = await userService.getPreferences(req.authUser!.id);
    return sendSuccess(res, preferences);
  }),

  updatePreferences: asyncHandler(async (req: Request, res: Response) => {
    const preferences = await userService.updatePreferences(
      req.authUser!.id,
      req.body
    );
    return sendSuccess(res, preferences, {
      message: "Preferences updated successfully",
    });
  }),

  adminUpdateRole: asyncHandler(async (req: Request, res: Response) => {
    const updated = await userService.adminUpdateRole(
      req.params.id,
      req.body.role,
      req.authUser!.id
    );
    return sendSuccess(res, updated, {
      message: "User role updated successfully",
    });
  }),

  adminUpdateStatus: asyncHandler(async (req: Request, res: Response) => {
    const updated = await userService.adminUpdateStatus(
      req.params.id,
      req.body.isActive,
      req.authUser!.id
    );
    return sendSuccess(res, updated, {
      message: "User status updated successfully",
    });
  }),
};
