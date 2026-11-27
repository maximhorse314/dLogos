import type { ErrorCode } from "./registry";

const BRAND = Symbol.for("dlogos.AppError");

/**
 * An operation that did not happen, for a reason the caller can name (`code`, from `ERRORS`).
 * Services throw it for expected failures only; anything else propagates raw and `callService`
 * reports it. The one class in the backend (needed for `instanceof`).
 *
 * - `details`: developer context (field errors, ids); logged, never sent to the client.
 * - `userMessage`: set by `callService` (from `effects`) or `guard` (its `messages`); a service
 *   never sets it.
 * - `handled`: `callService` has already logged/reported what needed it, so the boundary
 *   (`toEnvelope`, `toResponse`) does not report it again.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  details?: Record<string, unknown>;
  userMessage?: string;
  handled = false;
  override cause?: unknown;
  readonly [BRAND] = true;

  constructor(code: ErrorCode, options: { details?: Record<string, unknown>; cause?: unknown } = {}) {
    super(code);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = "AppError";
    this.code = code;
    if (options.details) this.details = options.details;
    if (options.cause !== undefined) this.cause = options.cause;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError || (typeof error === "object" && error !== null && (error as { [BRAND]?: unknown })[BRAND] === true);
}

/** An `AppError` as is; anything else becomes `internal`, keeping the original as `cause`. */
export function toAppError(error: unknown): AppError {
  return isAppError(error) ? error : new AppError("internal", { cause: error });
}
