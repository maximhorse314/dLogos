/**
 * A thrown value's message for a log line or a job row.
 * - The app's `callService` turns an unexpected error into an `internal` AppError (it already
 *   reported it) and keeps the original as `cause`: that original is the useful line.
 * - A failed Drizzle query's message is the whole SQL and its parameters ("Failed query: ...");
 *   the database's own error (its `cause`) is what PostgREST used to answer, and all a row needs.
 * Any other AppError reads as its code.
 */
export function errorMessage(err: unknown): string {
  let e = err as { code?: unknown; cause?: unknown; message?: unknown } | null;
  if (e?.code === "internal" && e.cause instanceof Error) e = e.cause as typeof e;
  if (typeof e?.message === "string" && e.message.startsWith("Failed query:") && e.cause instanceof Error) return e.cause.message;
  if (e instanceof Error) return e.message;
  return String(err);
}
