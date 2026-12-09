export interface ValidationFieldError {
  field: string;
  message: string;
}

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly errors: ValidationFieldError[];
  public readonly fieldErrors: Record<string, string[]>;
  public readonly isOperational: boolean;

  constructor(
    statusCode: number,
    message: string,
    options?: {
      code?: string;
      errors?: ValidationFieldError[];
      fieldErrors?: Record<string, string[]>;
      isOperational?: boolean;
    }
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.statusCode = statusCode;
    this.code = options?.code ?? "API_ERROR";
    this.errors = options?.errors ?? [];
    this.fieldErrors = options?.fieldErrors ?? {};
    this.isOperational = options?.isOperational ?? true;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(
    message: string,
    errors?: ValidationFieldError[],
    fieldErrors?: Record<string, string[]>
  ): ApiError {
    return new ApiError(400, message, {
      code: "BAD_REQUEST",
      errors,
      fieldErrors,
    });
  }

  static unauthorized(message = "Authentication required"): ApiError {
    return new ApiError(401, message, { code: "UNAUTHORIZED" });
  }

  static forbidden(
    message = "You do not have permission to perform this action"
  ): ApiError {
    return new ApiError(403, message, { code: "FORBIDDEN" });
  }

  static notFound(message = "Requested resource not found"): ApiError {
    return new ApiError(404, message, { code: "NOT_FOUND" });
  }

  static conflict(message: string): ApiError {
    return new ApiError(409, message, { code: "CONFLICT" });
  }
}
