import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Application } from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import { corsOptions } from "./config/cors";
import { errorHandler } from "./middleware/error.middleware";
import { notFoundHandler } from "./middleware/notFound.middleware";
import { apiRateLimiter } from "./middleware/rateLimit.middleware";
import { requestLogger } from "./middleware/requestLogger.middleware";
import { sanitizeInputs } from "./middleware/sanitize.middleware";
import activityRoutes from "./routes/activity.routes";
import authRoutes from "./routes/auth.routes";
import commentRoutes from "./routes/comment.routes";
import dashboardRoutes from "./routes/dashboard.routes";
import notificationRoutes from "./routes/notification.routes";
import projectRoutes from "./routes/project.routes";
import taskRoutes from "./routes/task.routes";
import userRoutes from "./routes/user.routes";
import { sendSuccess } from "./utils/ApiResponse";

export function createApp(): Application {
  const app = express();

  app.disable("x-powered-by");

  app.use(helmet());
  app.use(cors(corsOptions));
  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));
  app.use(sanitizeInputs);
  app.use(requestLogger);

  app.use("/api", apiRateLimiter);

  app.get("/api/health", (_req, res) => {
    return sendSuccess(
      res,
      {
        status: "ok",
        database:
          mongoose.connection.readyState === 1 ? "connected" : "disconnected",
      },
      { message: "TaskFlow API is running" }
    );
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/projects", projectRoutes);
  app.use("/api/tasks", taskRoutes);
  app.use("/api/comments", commentRoutes);
  app.use("/api/activities", activityRoutes);
  app.use("/api/dashboard", dashboardRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/notifications", notificationRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
