// Framework-free: ops-runner imports this under plain Node. `rethrowNextErrors` (imports `next`)
// is `@/lib/errors/next`, for Next boundaries only.
export { ERRORS, isErrorCode, type ErrorCode } from "./registry";
export { AppError, isAppError, toAppError } from "./AppError";
export { logEvent, reportError, type LogContext, type LogLevel } from "./report";
export { isFrameworkSignal, isPrerenderAbort } from "./signals";
