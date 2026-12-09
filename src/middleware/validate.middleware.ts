import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";
import { ApiError, type ValidationFieldError } from "../utils/ApiError";

type ValidationTarget = "body" | "query" | "params";

export function validate(
  schema: ZodTypeAny,
  target: ValidationTarget = "body"
) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[target]);

    if (!result.success) {
      const errors: ValidationFieldError[] = result.error.issues.map(
        (issue) => ({
          field: issue.path.join(".") || target,
          message: issue.message,
        })
      );

      const fieldErrors: Record<string, string[]> = {};
      for (const err of errors) {
        if (!fieldErrors[err.field]) {
          fieldErrors[err.field] = [];
        }
        fieldErrors[err.field].push(err.message);
      }

      next(
        ApiError.badRequest(
          errors[0]?.message ?? "Validation failed",
          errors,
          fieldErrors
        )
      );
      return;
    }

    req[target] = result.data;
    next();
  };
}
