import type { Request, Response } from "express";
import { activityService } from "../services/activity.service";
import { projectService } from "../services/project.service";
import { taskService } from "../services/task.service";
import { sendSuccess } from "../utils/ApiResponse";
import { asyncHandler } from "../utils/asyncHandler";

export const projectController = {
  create: asyncHandler(async (req: Request, res: Response) => {
    const project = await projectService.createProject(req.body, req.authUser!);
    return sendSuccess(res, project, {
      statusCode: 201,
      message: "Project created successfully",
    });
  }),

  list: asyncHandler(async (req: Request, res: Response) => {
    const { projects, pagination } = await projectService.listProjects(
      req.query,
      req.authUser!
    );
    return sendSuccess(res, projects, { pagination });
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    const project = await projectService.getProjectById(
      req.params.id,
      req.authUser!
    );
    return sendSuccess(res, project);
  }),

  update: asyncHandler(async (req: Request, res: Response) => {
    const project = await projectService.updateProject(
      req.params.id,
      req.body,
      req.authUser!
    );
    return sendSuccess(res, project, {
      message: "Project updated successfully",
    });
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    await projectService.deleteProject(req.params.id, req.authUser!);
    return sendSuccess(res, null, {
      message: "Project deleted successfully",
    });
  }),

  addMembers: asyncHandler(async (req: Request, res: Response) => {
    const project = await projectService.addProjectMembers(
      req.params.id,
      req.body.userIds,
      req.authUser!
    );
    return sendSuccess(res, project, {
      message: "Project members updated successfully",
    });
  }),

  removeMember: asyncHandler(async (req: Request, res: Response) => {
    const project = await projectService.removeProjectMember(
      req.params.id,
      req.params.userId,
      req.authUser!
    );
    return sendSuccess(res, project, {
      message: "Member removed from project",
    });
  }),

  getTasks: asyncHandler(async (req: Request, res: Response) => {
    const tasks = await taskService.getTasksByProject(
      req.params.id,
      req.authUser!
    );
    return sendSuccess(res, tasks);
  }),

  getActivities: asyncHandler(async (req: Request, res: Response) => {
    const activities = await activityService.getProjectActivities(
      req.params.id,
      req.authUser!
    );
    return sendSuccess(res, activities);
  }),
};
