import pino from "pino";
import { env } from "../config/env";

export const logger = pino({
  level: env.NODE_ENV === "test" ? "silent" : env.NODE_ENV === "production" ? "info" : "debug",
  redact: {
    paths: [
      "password",
      "currentPassword",
      "newPassword",
      "accessToken",
      "refreshToken",
      "token",
      "req.headers.authorization",
      "req.headers.cookie",
      "*.password",
      "*.token",
      "*.authorization",
    ],
    censor: "[REDACTED]",
  },
  base: {
    service: "taskflow-backend",
    env: env.NODE_ENV,
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
