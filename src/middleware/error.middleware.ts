import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";
import { logger } from "../utils/logger";

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): Response {
  let statusCode = 500;
  let message = "Internal server error";
  let code = "INTERNAL_ERROR";
  let errors: Array<{ field: string; message: string }> = [];
  let fieldErrors: Record<string, string[]> = {};

  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    code = err.code;
    errors = err.errors;
    fieldErrors = err.fieldErrors;
  } else if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    code = "VALIDATION_ERROR";
    errors = Object.values(err.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
    for (const item of errors) {
      fieldErrors[item.field] = [item.message];
    }
    message = errors[0]?.message ?? "Database validation failed";
  } else if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    code = "INVALID_ID";
    message = `Invalid ${err.path}: ${String(err.value)}`;
  } else if (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  ) {
    statusCode = 409;
    code = "DUPLICATE_KEY";
    const keyValue = (err as { keyValue?: Record<string, unknown> }).keyValue;
    const dupField = keyValue ? Object.keys(keyValue)[0] : "field";
    message = `An account or record with this ${dupField} already exists`;
    errors = [{ field: dupField, message }];
    fieldErrors = { [dupField]: [message] };
  } else if (err instanceof multer.MulterError) {
    statusCode = 400;
    code = "UPLOAD_ERROR";
    message = err.message;
  } else if (err instanceof Error) {
    if (err.message.includes("CORS policy")) {
      statusCode = 403;
      code = "CORS_ERROR";
      message = err.message;
    } else if (err.name === "TokenExpiredError") {
      statusCode = 401;
      code = "TOKEN_EXPIRED";
      message = "Authentication token has expired";
    } else if (err.name === "JsonWebTokenError") {
      statusCode = 401;
      code = "INVALID_TOKEN";
      message = "Invalid authentication token";
    } else {
      message =
        env.NODE_ENV === "production"
          ? "An unexpected error occurred"
          : err.message || message;
    }
  }

  if (statusCode >= 500) {
    logger.error(
      {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        err,
      },
      "Unhandled server error"
    );
  } else {
    logger.warn(
      {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode,
        code,
        message,
      },
      "Operational API error"
    );
  }

  return res.status(statusCode).json({
    success: false,
    message,
    code,
    errors,
    ...(Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
    ...(env.NODE_ENV === "development" && err instanceof Error
      ? { stack: err.stack }
      : {}),
  });
}
