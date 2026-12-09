import type { Response } from "express";
import type { PaginationMeta } from "./pagination";

export interface SuccessEnvelope<T> {
  success: true;
  message?: string;
  data: T;
  pagination?: PaginationMeta;
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  options?: {
    statusCode?: number;
    message?: string;
    pagination?: PaginationMeta;
  }
): Response {
  const statusCode = options?.statusCode ?? 200;
  const body: SuccessEnvelope<T> = {
    success: true,
    ...(options?.message ? { message: options.message } : {}),
    data,
    ...(options?.pagination ? { pagination: options.pagination } : {}),
  };

  return res.status(statusCode).json(body);
}
