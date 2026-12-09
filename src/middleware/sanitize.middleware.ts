import type { NextFunction, Request, Response } from "express";
import { stripNoSqlOperators } from "../utils/sanitize";

export function sanitizeInputs(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (req.body && typeof req.body === "object") {
    req.body = stripNoSqlOperators(req.body);
  }
  if (req.query && typeof req.query === "object") {
    req.query = stripNoSqlOperators(req.query);
  }
  if (req.params && typeof req.params === "object") {
    req.params = stripNoSqlOperators(req.params);
  }
  next();
}
