import type { NextFunction, Request, Response } from "express";
import { User } from "../models/User.model";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import { toUserDTO } from "../utils/dto";
import { verifyAccessToken } from "../utils/generateToken";

export const ACCESS_COOKIE_NAME = "taskflow_access_token";
export const REFRESH_COOKIE_NAME = "taskflow_refresh_token";

function extractAccessToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  return null;
}

export const authenticate = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractAccessToken(req);
    if (!token) {
      throw ApiError.unauthorized("Authentication token is missing");
    }

    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch {
      throw ApiError.unauthorized("Invalid or expired authentication token");
    }

    const userDoc = await User.findById(decoded.sub);
    if (!userDoc) {
      throw ApiError.unauthorized("Authenticated account no longer exists");
    }

    if (!userDoc.isActive) {
      throw ApiError.unauthorized("This user account has been deactivated");
    }

    req.authUser = {
      id: userDoc._id.toString(),
      role: userDoc.role,
      user: toUserDTO(userDoc),
    };

    next();
  }
);
