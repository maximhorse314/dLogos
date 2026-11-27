import { headers as requestHeaders } from "next/headers";
import type { z } from "zod";
import { AppError, isAppError, type ErrorCode } from "@/lib/errors";
import type { AdminActor } from "@/services/admin/actor";
import type { ServerIdentity } from "@/utils/serverIdentity";
import { checkOrigin, clientIp, corsHeaders, detectBot, headerReader, type CorsMode, type HeaderRead } from "./http";
import { isDLogosEmail } from "@/utils/utils";
import { limit, parseInput, readViewer, requireActor, requireAdmin, requireApiKey, requireFan, requireViewer, type ApiKey, type RateLimit } from "./steps";
import type { PodcastRole } from "./roles";

/**
 * THE REQUEST PIPE (docs/playbooks/actions.md §2, docs/features/api/playbook.md): one config, the
 * steps in a fixed order, `AppError` on any refusal. `guard` serves Server Actions; `guardRequest`
 * serves the route handlers that stay, adding the HTTP-only steps. It only decides whether a
 * request may enter: capture, logging and messages on success stay in `callService` / `effects`.
 *
 *   (routes: method, CORS) → rate limit → (routes: origin, bot) → auth → schema → role
 */

/**
 * `admin`: a dLogos address on the deep token. `hub`: any verified deep token with an address (a
 * dLogos admin or a podcast manager); the per-page grant is checked in the service through the
 * actor (`services/admin` `requireHubRole`), so `isAdmin` says only whether it is a dLogos address.
 */
export type GuardAuth = "none" | "viewer" | "admin" | "hub" | "apiKey" | "fanToken";

export type GuardConfig<S extends z.ZodTypeAny> = {
  /** zod; a failure is `invalid_input` with the field errors as details. */
  schema: S;
  /** Default "none" (the viewer is still read when the cookie is there). */
  auth?: GuardAuth;
  /** `<ip>:<key>` (or per signed-in viewer, `by: "viewer"`); `windowMs` defaults to a minute. Reuse a route's path as the key to share its budget. */
  limit?: RateLimit;
  /** The caller's Supabase access token for `admin` / `hub` / `fanToken` (a Server Action's argument; routes read `Authorization`). */
  token?: unknown;
  /** For `auth: "apiKey"`: the header carrying the key and the env var holding it. */
  apiKey?: ApiKey;
  /** User messages for the refusals this surface words its own way (`invalid_input`, `sign_in`, ...). */
  messages?: Partial<Record<ErrorCode, string>>;
  /**
   * With `auth: "hub"`: who may pass, by their role on the show the input names (`podcastRole`,
   * `./roles.ts`, CLAUDE.md §3 rule 19); any other caller is `forbidden`.
   */
  role?: { allow: readonly PodcastRole[]; podcastId: (input: z.infer<S>) => string | null | undefined };
};

export type Guarded<T> = {
  input: T;
  /** The identity cookie's viewer (verified), or null. */
  viewer: ServerIdentity | null;
  /** True only when `auth: "admin"` passed, or `auth: "hub"` on a dLogos address; never from the cookie. */
  isAdmin: boolean;
  /** The verified caller, for `auth: "admin"` and `auth: "hub"`. */
  admin: (AdminActor & { email: string }) | null;
  /** The fan's profile id, for `auth: "fanToken"`. */
  fanId: string | null;
  /** The caller's role on the show, when the config asked for `role`. */
  role: PodcastRole | null;
  ip: string;
};

/** The `role` step: the caller's role on the input's show, or `forbidden`. */
async function requireRole<S extends z.ZodTypeAny>(config: GuardConfig<S>, admin: Guarded<unknown>["admin"], input: z.infer<S>): Promise<PodcastRole | null> {
  if (!config.role) return null;
  if (!admin) throw new Error("guard: \"role\" needs auth \"hub\"");
  const [{ getDb }, { podcastRole }] = await Promise.all([import("@/db/client"), import("./roles")]);
  const role = await podcastRole(await getDb(), { actor: admin, podcastId: config.role.podcastId(input) });
  if (!role || !config.role.allow.includes(role)) throw new AppError("forbidden", { details: { reason: "role", role } });
  return role;
}

async function authorize(read: HeaderRead, config: Pick<GuardConfig<z.ZodTypeAny>, "auth" | "apiKey">, token: unknown) {
  const auth = config.auth ?? "none";
  const out = { viewer: readViewer(read), isAdmin: false, admin: null as Guarded<unknown>["admin"], fanId: null as string | null };
  if (auth === "viewer") out.viewer = requireViewer(read);
  else if (auth === "admin") {
    out.admin = await requireAdmin(token);
    out.isAdmin = true;
  } else if (auth === "hub") {
    out.admin = await requireActor(token);
    out.isAdmin = isDLogosEmail(out.admin.email);
  } else if (auth === "fanToken") out.fanId = await requireFan(token);
  else if (auth === "apiKey") {
    if (!config.apiKey) throw new Error("guard: auth \"apiKey\" needs config.apiKey");
    requireApiKey(read, config.apiKey);
  }
  return out;
}

/** The surface's own wording for a refusal; the code stays the registry's. */
function worded(error: unknown, messages: GuardConfig<z.ZodTypeAny>["messages"]): unknown {
  if (isAppError(error) && messages?.[error.code] && !error.userMessage) error.userMessage = messages[error.code];
  return error;
}

async function pipe<S extends z.ZodTypeAny>(read: HeaderRead, ip: string, raw: () => unknown, config: GuardConfig<S>, token: unknown, before?: () => void): Promise<Guarded<z.infer<S>>> {
  try {
    if (config.limit) await limit(ip, config.limit, readViewer(read)?.profile_id);
    before?.();
    const who = await authorize(read, config, token);
    const input = parseInput(config.schema, await raw());
    return { input, ...who, role: await requireRole(config, who.admin, input), ip };
  } catch (error) {
    throw worded(error, config.messages);
  }
}

/** A Server Action's pipe: rate limit → auth → schema, over the action's own request. */
export async function guard<S extends z.ZodTypeAny>(raw: unknown, config: GuardConfig<S>): Promise<Guarded<z.infer<S>>> {
  const read = headerReader(await requestHeaders());
  return pipe(read, clientIp(read), () => raw, config, config.token);
}

export type RouteGuardConfig<S extends z.ZodTypeAny> = GuardConfig<S> & {
  /** The methods this handler answers; anything else is `method_not_allowed`. */
  methods?: string[];
  /** CORS headers: true (allow-listed origins, credentials; default), "public" (`*` on GET), false. */
  cors?: CorsMode;
  /** Origin/Referer check (default true; lenient on a GET without `Authorization`). */
  origin?: boolean;
  /** Bot user-agent block (default true). */
  bots?: boolean;
  /** The input to validate, when it is not the query (GET, HEAD, DELETE) or the JSON body (e.g. route params merged in). */
  raw?: unknown;
};

const BODYLESS = new Set(["GET", "HEAD", "DELETE", "OPTIONS"]);

/** The query for a body-less method, else the JSON body ({} when empty). Bad JSON is `invalid_input`. */
async function requestInput(request: Request): Promise<unknown> {
  if (BODYLESS.has(request.method)) return Object.fromEntries(new URL(request.url).searchParams);
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("invalid_input", { details: { body: "not JSON" } });
  }
}

const bearer = (read: HeaderRead) => read("authorization")?.replace(/^Bearer\s+/i, "") || undefined;

/** The CORS headers a route's reply carries, success or failure (pass them to `toResponse`). */
export function routeHeaders(request: Request, config: Pick<RouteGuardConfig<z.ZodTypeAny>, "cors" | "methods">): Headers {
  return corsHeaders(headerReader(request.headers), request.method, config.cors ?? true, config.methods ?? [request.method]);
}

/** A route's `OPTIONS` export: the CORS preflight. */
export function preflight(request: Request, config: Pick<RouteGuardConfig<z.ZodTypeAny>, "cors" | "methods">): Response {
  return new Response(null, { status: 200, headers: routeHeaders(request, config) });
}

/** A kept route's pipe: method → rate limit → origin → bot → auth → schema; returns the reply's headers too. */
export async function guardRequest<S extends z.ZodTypeAny>(request: Request, config: RouteGuardConfig<S>): Promise<Guarded<z.infer<S>> & { headers: Headers }> {
  const read = headerReader(request.headers);
  if (config.methods && !config.methods.includes(request.method)) throw worded(new AppError("method_not_allowed", { details: { method: request.method } }), config.messages);
  const checks = () => {
    if ((config.origin ?? true) && !checkOrigin(read, request.method).isValid) throw new AppError("forbidden", { details: { check: "origin" } });
    if ((config.bots ?? true) && detectBot(read("user-agent")).isBot) throw new AppError("forbidden", { details: { check: "bot" } });
  };
  const raw = () => ("raw" in config ? config.raw : requestInput(request));
  const guarded = await pipe(read, clientIp(read), raw, config, config.token ?? bearer(read), checks);
  return { ...guarded, headers: routeHeaders(request, config) };
}
