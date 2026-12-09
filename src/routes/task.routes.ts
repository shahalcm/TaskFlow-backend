import { Router } from "express";
import multer from "multer";
import { commentController } from "../controllers/comment.controller";
import { taskController } from "../controllers/task.controller";
import { authenticate } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { ApiError } from "../utils/ApiError";
import { commentSchema } from "../validators/comment.validator";
import {
  createTaskSchema,
  updateTaskSchema,
  updateTaskStatusSchema,
} from "../validators/task.validator";

const ALLOWED_ATTACHMENT_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max
  },
  fileFilter(_req, file, callback) {
    if (!ALLOWED_ATTACHMENT_MIMES.has(file.mimetype)) {
      callback(
        ApiError.badRequest(
          "Unsupported file type. Allowed: images, PDF, TXT, CSV, DOCX, XLSX, ZIP"
        )
      );
      return;
    }
    callback(null, true);
  },
});

const router = Router();

router.use(authenticate);

// Static task routes must precede /:id
router.get("/my-tasks", taskController.myTasks);
router.get("/overdue", taskController.overdue);
router.get("/upcoming", taskController.upcoming);

router.post("/", validate(createTaskSchema), taskController.create);
router.get("/", taskController.list);
router.get("/:id", taskController.getById);
router.put("/:id", validate(updateTaskSchema), taskController.update);
router.patch("/:id", validate(updateTaskSchema), taskController.update);
router.patch(
  "/:id/status",
  validate(updateTaskStatusSchema),
  taskController.updateStatus
);
router.delete("/:id", taskController.remove);
router.get("/:id/activities", taskController.getActivities);

// Nested task comment routes
router.get("/:taskId/comments", commentController.listByTask);
router.post(
  "/:taskId/comments",
  validate(commentSchema),
  commentController.create
);
router.delete("/:taskId/comments/:commentId", commentController.remove);

// Nested task attachment routes
router.get("/:id/attachments", taskController.listAttachments);
router.post(
  "/:id/attachments",
  attachmentUpload.single("file"),
  taskController.uploadAttachment
);
router.get(
  "/:id/attachments/:attachmentId/download",
  taskController.downloadAttachment
);
router.delete(
  "/:id/attachments/:attachmentId",
  taskController.deleteAttachment
);

export default router;
