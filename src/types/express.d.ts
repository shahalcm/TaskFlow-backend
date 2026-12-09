import type { SafeUserDTO, UserRole } from "./auth.types";

export interface AuthenticatedRequestUser {
  id: string;
  role: UserRole;
  user: SafeUserDTO;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedRequestUser;
      requestId?: string;
    }
  }
}

export {};
