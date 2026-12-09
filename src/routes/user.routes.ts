import { Router } from "express";
import multer from "multer";
import { userController } from "../controllers/user.controller";
import { authenticate } from "../middleware/auth.middleware";
import { authorizeRoles } from "../middleware/role.middleware";
import { validate } from "../middleware/validate.middleware";
import { ApiError } from "../utils/ApiError";
import {
  adminUpdateRoleSchema,
  adminUpdateStatusSchema,
  updatePreferencesSchema,
  updateProfileSchema,
} from "../validators/user.validator";

const ALLOWED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024, // 2 MB max
  },
  fileFilter(_req, file, callback) {
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      callback(
        ApiError.badRequest(
          "Only PNG, JPEG, WEBP, and GIF image files are allowed"
        )
      );
      return;
    }
    callback(null, true);
  },
});

const router = Router();

router.use(authenticate);

router.get("/", userController.list);

// Profile & preference routes must precede /:id
router.get("/profile", userController.getProfile);
router.put(
  "/profile",
  validate(updateProfileSchema),
  userController.updateProfile
);
router.patch(
  "/profile",
  validate(updateProfileSchema),
  userController.updateProfile
);
router.post(
  "/profile/avatar",
  avatarUpload.single("avatar"),
  userController.uploadAvatar
);
router.patch(
  "/profile/avatar",
  avatarUpload.single("avatar"),
  userController.uploadAvatar
);

router.get("/preferences", userController.getPreferences);
router.patch(
  "/preferences",
  validate(updatePreferencesSchema),
  userController.updatePreferences
);

router.get("/:id", userController.getById);
router.get("/:id/tasks", userController.getMemberTasks);
router.get("/:id/projects", userController.getMemberProjects);

// Admin-only user management
router.patch(
  "/:id/role",
  authorizeRoles("admin"),
  validate(adminUpdateRoleSchema),
  userController.adminUpdateRole
);
router.patch(
  "/:id/status",
  authorizeRoles("admin"),
  validate(adminUpdateStatusSchema),
  userController.adminUpdateStatus
);

export default router;
