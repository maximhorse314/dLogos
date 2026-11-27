import type { NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { errorResponse, successResponse } from "@/utils/apiHelpers";

/**
 * ONE SERVICE, TWO CALLERS.
 *
 * An API route and a server-side caller (a Server Component loader, a Server
 * Action) share a service that returns a `ServiceResult`: the standard envelope
 * plus the HTTP status the route would send. The route writes it as-is
 * (`sendServiceResult`); the server caller reads it in-process, with no HTTP hop
 * back into our own API — which would cost a round trip and land every viewer in
 * the rate limiter's one shared `<server ip>:<path>` bucket.
 *
 * Auth, rate limiting and query-string parsing stay in the route: they are about
 * the HTTP request, not the operation.
 *
 * @deprecated Services throw `AppError` and callers use `callService` + `ok`/`toEnvelope`/`toResponse`
 * (lib/services/callService.ts, lib/guard). Kept working until the services sweep removes it.
 */
export type ServiceResult<T = unknown> = {
  status: number;
  body: ApiResponse<T>;
};

/** @deprecated Return plain data from the service; see `ServiceResult`. */
export function serviceOk<T>(data: T, message?: string, status = 200): ServiceResult<T> {
  return { status, body: successResponse(data, message) };
}

/**
 * `error` is the developer-facing code (never a raw driver message); `message` is for the user.
 * @deprecated Throw `new AppError(code)` (lib/errors); see `ServiceResult`.
 */
export function serviceFail(status: number, error: string, message?: string): ServiceResult<never> {
  return { status, body: errorResponse(error, message) as ApiResponse<never> };
}

/** The route's half: send the result. A 204 has no body. @deprecated Use `toResponse` (lib/guard). */
export function sendServiceResult(res: NextApiResponse, result: ServiceResult<unknown>) {
  if (result.status === 204) return res.status(204).end();
  return res.status(result.status).json(result.body);
}

/**
 * A server caller's half: the data of a successful result, or a thrown Error
 * naming the status and code — for `degrade()`-style loaders that log and fall
 * back to an empty shape.
 * @deprecated Loaders call `callService`, whose failure throws an `AppError`.
 */
export function unwrapServiceResult<T>(result: ServiceResult<T>, what: string): T {
  if (result.body.success) return result.body.data as T;
  throw new Error(`${what} → ${result.status} ${result.body.error ?? ""}`.trim());
}
