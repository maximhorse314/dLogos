import { AppError, ERRORS, isAppError, type ErrorCode } from "@/lib/errors";

/**
 * A pledge or boost refusal: the registry code (`lib/errors/pledging.ts` holds the pledging block
 * with its status and default sentence), with developer facts in `details`. Services never carry
 * user text; an action's `effects` words a refusal for its surface when the default will not do.
 */
export function pledgeRefusal(code: ErrorCode, details?: Record<string, unknown>, cause?: unknown): AppError {
  return new AppError(code, { ...(details ? { details } : {}), ...(cause !== undefined ? { cause } : {}) });
}

/** A refusal whose status is 5xx: a half-done write or an unexpected state someone must look at. */
export function isServerRefusal(error: unknown): error is AppError {
  return isAppError(error) && ERRORS[error.code].status >= 500;
}
