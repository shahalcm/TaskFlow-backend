import { Router } from "express";
import { projectController } from "../controllers/project.controller";
import { authenticate } from "../middleware/auth.middleware";
import { authorizeRoles } from "../middleware/role.middleware";
import { validate } from "../middleware/validate.middleware";
import {
  addProjectMembersSchema,
  createProjectSchema,
  updateProjectSchema,
} from "../validators/project.validator";

const router = Router();

router.use(authenticate);

router.post(
  "/",
  authorizeRoles("admin", "project_manager"),
  validate(createProjectSchema),
  projectController.create
);
router.get("/", projectController.list);
router.get("/:id", projectController.getById);
router.put(
  "/:id",
  authorizeRoles("admin", "project_manager"),
  validate(updateProjectSchema),
  projectController.update
);
router.patch(
  "/:id",
  authorizeRoles("admin", "project_manager"),
  validate(updateProjectSchema),
  projectController.update
);
router.delete(
  "/:id",
  authorizeRoles("admin", "project_manager"),
  projectController.remove
);

router.post(
  "/:id/members",
  authorizeRoles("admin", "project_manager"),
  validate(addProjectMembersSchema),
  projectController.addMembers
);
router.delete(
  "/:id/members/:userId",
  authorizeRoles("admin", "project_manager"),
  projectController.removeMember
);

router.get("/:id/tasks", projectController.getTasks);
router.get("/:id/activities", projectController.getActivities);

export default router;
