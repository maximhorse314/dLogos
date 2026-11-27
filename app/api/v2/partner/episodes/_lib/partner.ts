import { z } from "zod";
import { AppError, isAppError, reportError, type ErrorCode } from "@/lib/errors";
import { toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { authenticatePartnerToken, type PartnerToken } from "@/services/partnerTokens";

/**
 * THE PARTNER EPISODE ROUTES' SHARED STEPS (docs/features/episodes/architecture-partner-api.md).
 * Server-to-server callers: no CORS, no origin or bot check (a partner's client sends neither an
 * Origin nor a browser user agent). The order stays the API's: method → partner token → input, so
 * an unauthenticated caller learns nothing about the input's shape. The error codes are the
 * partners' contract and stay as they were (`invalid_body`, `invalid_query`, `internal_error`,
 * `token_lookup_failed`, a JSON 405 "Method not allowed.").
 */
export const PARTNER = {
  cors: false,
  origin: false,
  bots: false,
  schema: z.unknown(),
  raw: null,
  messages: { method_not_allowed: "Method not allowed." },
} as const;

/** Partners answer a preflight with an empty 204, as before. */
export const partnerPreflight = () => new Response(null, { status: 204 });

function handledAs(code: ErrorCode, cause: unknown): AppError {
  if (!(isAppError(cause) && cause.handled)) reportError(cause, { where: "partner episode API" });
  const error = new AppError(code, { cause });
  error.handled = true;
  return error;
}

/** The partner's bearer token (`partner_api_tokens`): `unauthorized` 401, or `token_lookup_failed` 500 when the lookup fails. */
export async function requirePartner(request: Request): Promise<PartnerToken> {
  try {
    const reply = await callService(authenticatePartnerToken, { authorization: request.headers.get("authorization") }, (r) =>
      r.ok || r.error.code !== "unauthorized" ? {} : { message: r.error.details?.reason === "missing" ? "Missing bearer token." : "Invalid or revoked token." },
    );
    return reply.data;
  } catch (error) {
    if (isAppError(error) && error.code === "unauthorized") throw error;
    throw handledAs("token_lookup_failed", error);
  }
}

/** The input, or the route's own code (`invalid_body` / `invalid_query`) with its sentence. */
export function parsePartnerInput<S extends z.ZodTypeAny>(schema: S, raw: unknown, code: "invalid_body" | "invalid_query", message: string): z.infer<S> {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const error = new AppError(code, { details: parsed.error.flatten() });
  error.userMessage = message;
  throw error;
}

/** A partner route's failure reply: an unexpected error answers the API's own `fallback` code, never `internal`. */
export function partnerFailure(error: unknown, fallback: ErrorCode = "internal_error"): Response {
  return toResponse(isAppError(error) && error.code !== "internal" ? error : handledAs(fallback, error));
}

/** A JSON 405 for the methods a partner route does not serve, as the API always answered. */
export function partnerMethodNotAllowed(): Response {
  const error = new AppError("method_not_allowed");
  error.userMessage = PARTNER.messages.method_not_allowed;
  return toResponse(error);
}
