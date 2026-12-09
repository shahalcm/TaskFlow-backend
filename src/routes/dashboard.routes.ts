import { Router } from "express";
import { dashboardController } from "../controllers/dashboard.controller";
import { authenticate } from "../middleware/auth.middleware";

const router = Router();

router.use(authenticate);

router.get("/stats", dashboardController.stats);
router.get("/analytics", dashboardController.analytics);
router.get("/task-analytics", dashboardController.analytics);
router.get("/activities", dashboardController.recentActivities);
router.get("/recent-activities", dashboardController.recentActivities);
router.get("/my-tasks", dashboardController.myTasks);

export default router;
