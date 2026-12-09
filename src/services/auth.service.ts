import { User } from "../models/User.model";
import type { SafeUserDTO } from "../types/auth.types";
import { ApiError } from "../utils/ApiError";
import { toUserDTO } from "../utils/dto";
import {
  generateAccessToken,
  generateCryptoToken,
  generateRefreshToken,
  hashToken,
  verifyRefreshToken,
} from "../utils/generateToken";
import { logger } from "../utils/logger";

export interface AuthSessionResult {
  user: SafeUserDTO;
  accessToken: string;
  refreshToken: string;
  rememberMe: boolean;
}

export const authService = {
  async register(input: {
    fullName: string;
    email: string;
    password: string;
  }): Promise<AuthSessionResult> {
    const existing = await User.findOne({ email: input.email.toLowerCase() });
    if (existing) {
      throw ApiError.conflict("An account with this email already exists");
    }

    const user = new User({
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      password: input.password,
      role: "team_member", // Strictly enforce least-privilege default role
      isActive: true,
      lastLogin: new Date(),
    });

    const accessToken = generateAccessToken(user._id.toString(), user.role);
    const { token: refreshToken } = generateRefreshToken(
      user._id.toString(),
      false
    );
    user.refreshTokenHash = hashToken(refreshToken);

    await user.save();

    return {
      user: toUserDTO(user),
      accessToken,
      refreshToken,
      rememberMe: false,
    };
  },

  async login(input: {
    email: string;
    password: string;
    rememberMe?: boolean;
  }): Promise<AuthSessionResult> {
    const user = await User.findOne({
      email: input.email.toLowerCase(),
    }).select("+password +refreshTokenHash");

    if (!user) {
      throw ApiError.unauthorized("Invalid email or password");
    }

    if (!user.isActive) {
      throw ApiError.unauthorized(
        "Your account has been deactivated. Contact an administrator."
      );
    }

    const passwordMatches = await user.comparePassword(input.password);
    if (!passwordMatches) {
      throw ApiError.unauthorized("Invalid email or password");
    }

    const rememberMe = Boolean(input.rememberMe);
    const accessToken = generateAccessToken(user._id.toString(), user.role);
    const { token: refreshToken } = generateRefreshToken(
      user._id.toString(),
      rememberMe
    );

    user.lastLogin = new Date();
    user.refreshTokenHash = hashToken(refreshToken);
    await user.save();

    return {
      user: toUserDTO(user),
      accessToken,
      refreshToken,
      rememberMe,
    };
  },

  async logout(userId?: string): Promise<void> {
    if (!userId) return;
    await User.findByIdAndUpdate(userId, { $set: { refreshTokenHash: null } });
  },

  async refresh(rawRefreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
    rememberMe: boolean;
    user: SafeUserDTO;
  }> {
    if (!rawRefreshToken) {
      throw ApiError.unauthorized("Refresh token is missing");
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(rawRefreshToken);
    } catch {
      throw ApiError.unauthorized("Invalid or expired refresh token");
    }

    const user = await User.findById(decoded.sub).select("+refreshTokenHash");
    if (!user || !user.isActive) {
      throw ApiError.unauthorized("Account not found or inactive");
    }

    const incomingHash = hashToken(rawRefreshToken);
    if (!user.refreshTokenHash || user.refreshTokenHash !== incomingHash) {
      // Possible token reuse: revoke stored session immediately
      user.refreshTokenHash = null;
      await user.save();
      throw ApiError.unauthorized("Refresh token has been revoked");
    }

    const rememberMe = Boolean(decoded.rememberMe);
    const accessToken = generateAccessToken(user._id.toString(), user.role);
    const { token: newRefreshToken } = generateRefreshToken(
      user._id.toString(),
      rememberMe
    );
    user.refreshTokenHash = hashToken(newRefreshToken);
    await user.save();

    return {
      accessToken,
      refreshToken: newRefreshToken,
      rememberMe,
      user: toUserDTO(user),
    };
  },

  async getCurrentUser(userId: string): Promise<SafeUserDTO> {
    const user = await User.findById(userId);
    if (!user || !user.isActive) {
      throw ApiError.unauthorized("User not found or inactive");
    }
    return toUserDTO(user);
  },

  async forgotPassword(email: string): Promise<void> {
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user || !user.isActive) {
      return; // Prevent user enumeration
    }

    const { raw, hash } = generateCryptoToken();
    user.resetPasswordTokenHash = hash;
    user.resetPasswordExpiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    await user.save();

    // In production, hand off `raw` to an email transport; never expose raw token in HTTP response or logs
    logger.info(
      { userId: user._id.toString(), hasToken: Boolean(raw) },
      "Password reset token generated"
    );
  },

  async resetPassword(token: string, newPassword: string): Promise<void> {
    const tokenHash = hashToken(token);
    const user = await User.findOne({
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpiresAt: { $gt: new Date() },
    }).select("+resetPasswordTokenHash +resetPasswordExpiresAt +password");

    if (!user) {
      throw ApiError.badRequest("Invalid or expired password reset token");
    }

    user.password = newPassword;
    user.resetPasswordTokenHash = null;
    user.resetPasswordExpiresAt = null;
    user.refreshTokenHash = null;
    await user.save();
  },

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string
  ): Promise<void> {
    const user = await User.findById(userId).select("+password");
    if (!user) {
      throw ApiError.notFound("User account not found");
    }

    const matches = await user.comparePassword(currentPassword);
    if (!matches) {
      throw ApiError.badRequest("Current password is incorrect");
    }

    user.password = newPassword;
    user.refreshTokenHash = null;
    await user.save();
  },
};
