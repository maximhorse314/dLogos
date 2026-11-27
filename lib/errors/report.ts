import { isAppError } from "./AppError";

/**
 * THE ONE LOGGER AND THE ONE ERROR REPORTER (docs/playbooks/services.md §5). Server code logs
 * through `logEvent` and reports through `reportError`, never a bare `console.error`.
 *
 * Reporting is a structured server log for now; sending it to PostHog error tracking is a later,
 * single change inside `reportError` (deferred by the engineer, docs/tech-debt.md).
 */

export type LogLevel = "info" | "warn" | "error";
export type LogContext = Record<string, unknown>;

/** An error as plain, loggable fields (an Error's own properties are not enumerable). */
function describe(error: unknown, depth = 0): unknown {
  if (!(error instanceof Error)) return error;
  const out: Record<string, unknown> = { name: error.name, message: error.message };
  if (isAppError(error)) {
    out.code = error.code;
    if (error.details) out.details = error.details;
  }
  const code = (error as { code?: unknown }).code;
  if (code !== undefined && out.code === undefined) out.code = code;
  if (error.stack) out.stack = error.stack;
  if (error.cause !== undefined && depth < 3) out.cause = describe(error.cause, depth + 1);
  return out;
}

function serialize(context: LogContext): LogContext {
  return Object.fromEntries(Object.entries(context).map(([k, v]) => [k, describe(v)]));
}

export function logEvent(level: LogLevel, msg: string, context: LogContext = {}): void {
  console[level](msg, serialize(context));
}

/**
 * An unexpected failure: logged with its context now, sent to error tracking once it is wired.
 * Never throws.
 */
export function reportError(error: unknown, context: LogContext = {}): void {
  try {
    logEvent("error", `[error] ${typeof context.where === "string" ? context.where : "unexpected"}`, { ...context, error });
  } catch {
    // A reporter must never take the caller down.
  }
}
