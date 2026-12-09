import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "../types/auth.types";
import { ApiError } from "../utils/ApiError";

export function authorizeRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      next(ApiError.unauthorized("Authentication required"));
      return;
    }

    if (!allowedRoles.includes(req.authUser.role)) {
      next(
        ApiError.forbidden(
          "You do not have permission to perform this action"
        )
      );
      return;
    }

    next();
  };
}
