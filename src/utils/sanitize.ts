import mongoose from "mongoose";
import { ApiError } from "./ApiError";

export function assertValidObjectId(id: string, label = "Resource"): void {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw ApiError.badRequest(`Invalid ${label} ID format`);
  }
}

export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Recursively removes keys starting with '$' or containing '.' to protect
 * MongoDB queries against operator injection on raw req.body/req.query/req.params.
 */
export function stripNoSqlOperators<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripNoSqlOperators(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object" && !(value instanceof Date)) {
    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key.startsWith("$") || key.includes(".")) {
        continue;
      }
      cleaned[key] = stripNoSqlOperators(val);
    }
    return cleaned as T;
  }
  return value;
}
