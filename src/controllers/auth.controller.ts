import type { CookieOptions, Request, Response } from "express";
import { env } from "../config/env";
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
} from "../middleware/auth.middleware";
import { authService } from "../services/auth.service";
import { sendSuccess } from "../utils/ApiResponse";
import { asyncHandler } from "../utils/asyncHandler";
import { verifyAccessToken, verifyRefreshToken } from "../utils/generateToken";

function getCookieSameSite(): "lax" | "none" {
  const isProd = env.NODE_ENV === "production";
  const hasRemoteOrigin =
    isProd &&
    env.FRONTEND_URL.split(",").some((origin) => {
      const trimmed = origin.trim();
      return trimmed.startsWith("https://") && !trimmed.includes("localhost");
    });
  return hasRemoteOrigin ? "none" : "lax";
}

function buildCookieOptions(maxAgeMs: number): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: getCookieSameSite(),
    path: "/",
    maxAge: maxAgeMs,
  };
}

function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string,
  rememberMe: boolean
): void {
  res.cookie(ACCESS_COOKIE_NAME, accessToken, buildCookieOptions(15 * 60 * 1000));
  const refreshMaxAge = rememberMe
    ? 30 * 24 * 60 * 60 * 1000
    : 7 * 24 * 60 * 60 * 1000;
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, buildCookieOptions(refreshMaxAge));
}

function clearAuthCookies(res: Response): void {
  const base: CookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: getCookieSameSite(),
    path: "/",
  };
  res.clearCookie(ACCESS_COOKIE_NAME, base);
  res.clearCookie(REFRESH_COOKIE_NAME, base);
}

export const authController = {
  register: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.register(req.body);
    setAuthCookies(res, result.accessToken, result.refreshToken, false);
    return sendSuccess(
      res,
      { user: result.user, accessToken: result.accessToken },
      { statusCode: 201, message: "Account registered successfully" }
    );
  }),

  login: asyncHandler(async (req: Request, res: Response) => {
    const result = await authService.login(req.body);
    setAuthCookies(
      res,
      result.accessToken,
      result.refreshToken,
      result.rememberMe
    );
    return sendSuccess(
      res,
      { user: result.user, accessToken: result.accessToken },
      { message: "Signed in successfully" }
    );
  }),

  logout: asyncHandler(async (req: Request, res: Response) => {
    let userId: string | undefined;

    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      try {
        userId = verifyAccessToken(authHeader.slice(7).trim()).sub;
      } catch {
        // Ignore expired access token during logout
      }
    }

    if (!userId && typeof req.cookies?.[REFRESH_COOKIE_NAME] === "string") {
      try {
        userId = verifyRefreshToken(req.cookies[REFRESH_COOKIE_NAME]).sub;
      } catch {
        // Ignore invalid refresh cookie during logout
      }
    }

    await authService.logout(userId);
    clearAuthCookies(res);
    return sendSuccess(res, null, { message: "Signed out successfully" });
  }),

  me: asyncHandler(async (req: Request, res: Response) => {
    const user = await authService.getCurrentUser(req.authUser!.id);
    return sendSuccess(res, user);
  }),

  refresh: asyncHandler(async (req: Request, res: Response) => {
    const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME];
    const rawToken =
      typeof cookieToken === "string" && cookieToken.length > 0
        ? cookieToken
        : typeof req.body?.refreshToken === "string"
          ? req.body.refreshToken
          : "";

    const result = await authService.refresh(rawToken);
    setAuthCookies(
      res,
      result.accessToken,
      result.refreshToken,
      result.rememberMe
    );
    return sendSuccess(
      res,
      { accessToken: result.accessToken, user: result.user },
      { message: "Session refreshed" }
    );
  }),

  forgotPassword: asyncHandler(async (req: Request, res: Response) => {
    await authService.forgotPassword(req.body.email);
    return sendSuccess(
      res,
      {
        message:
          "If an account exists for that email, password reset instructions have been sent.",
      },
      {
        message:
          "If an account exists for that email, password reset instructions have been sent.",
      }
    );
  }),

  resetPassword: asyncHandler(async (req: Request, res: Response) => {
    await authService.resetPassword(req.body.token, req.body.password);
    clearAuthCookies(res);
    return sendSuccess(res, null, {
      message: "Password has been reset successfully",
    });
  }),

  changePassword: asyncHandler(async (req: Request, res: Response) => {
    await authService.changePassword(
      req.authUser!.id,
      req.body.currentPassword,
      req.body.newPassword
    );
    clearAuthCookies(res);
    return sendSuccess(res, null, {
      message: "Password updated successfully",
    });
  }),
};
