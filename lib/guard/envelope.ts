import type { Envelope } from "@/types/api";
import { ERRORS, isAppError, reportError } from "@/lib/errors";
import { rethrowNextErrors } from "@/lib/errors/next";

/**
 * THE BOUNDARY: the one `catch` of a Server Action or a kept route turns its outcome into the
 * envelope (`{ success, data, message, error }`, docs/features/api/playbook.md). Internals never
 * reach the client: `error` is a registry code, `message` a user sentence.
 */

/** A `callService` reply as the success envelope. */
export function ok<T>(reply: { data: T; message?: string }): Envelope<T> {
  return { success: true, data: reply.data, message: reply.message, error: null };
}

/**
 * Any thrown value as the failure envelope. Next's own errors (`redirect()`, `notFound()`, a
 * prerender abort) are rethrown first. An `AppError` keeps its code and the message `effects` or
 * `guard` chose (else the code's default); anything else is reported here (unless `callService`
 * already did) and answered as `internal`.
 */
export function toEnvelope(error: unknown): Envelope<never> {
  rethrowNextErrors(error);
  if (isAppError(error) && error.code !== "internal") {
    return { success: false, data: null, error: error.code, message: error.userMessage ?? ERRORS[error.code].message };
  }
  if (!(isAppError(error) && error.handled)) reportError(error, { where: "boundary" });
  return { success: false, data: null, error: "internal", message: (isAppError(error) && error.userMessage) || ERRORS.internal.message };
}

const isEnvelope = (value: unknown): value is { success: boolean; error?: string | null } =>
  typeof value === "object" && value !== null && !(value instanceof Error) && typeof (value as { success?: unknown }).success === "boolean";

/**
 * A route handler's reply: an envelope, or a thrown value (through `toEnvelope`), as JSON with the
 * registry's status for its code (200 on success unless `init.status`), plus the guard's headers.
 */
export function toResponse(result: unknown, init: { status?: number; headers?: HeadersInit } = {}): Response {
  const envelope = isEnvelope(result) ? result : toEnvelope(result);
  const code = envelope.error;
  const status = init.status ?? (envelope.success ? 200 : code && code in ERRORS ? ERRORS[code as keyof typeof ERRORS].status : 500);
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(envelope), { status, headers });
}
