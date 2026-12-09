import { Router } from "express";
import { commentController } from "../controllers/comment.controller";
import { authenticate } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import { commentSchema } from "../validators/comment.validator";

const router = Router();

router.use(authenticate);

router.put("/:commentId", validate(commentSchema), commentController.update);
router.patch("/:commentId", validate(commentSchema), commentController.update);
router.delete("/:commentId", commentController.remove);

export default router;
