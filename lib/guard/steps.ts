import crypto from "crypto";
import type { z } from "zod";
import { AppError } from "@/lib/errors";
import { rateLimitStore } from "@/lib/rateLimit/store";
import type { AdminActor } from "@/services/admin/actor";
import { isDLogosEmail } from "@/utils/utils";
import { readServerIdentity, type ServerIdentity } from "@/utils/serverIdentity";
import type { HeaderRead } from "./http";

/**
 * `guard`'s steps, each usable on its own. Every step either returns what it established or throws
 * an `AppError` with a registry code; none of them logs, captures or answers.
 */

export type RateLimit = {
  key: string;
  max: number;
  /** Default a minute; a daily quota is `86_400_000`. */
  windowMs?: number;
  /** Whose budget: the client IP (default), or the signed-in profile (falls back to the IP signed out). */
  by?: "ip" | "viewer";
};

/** One hit on `<ip>:<key>` (or `viewer:<profile id>:<key>`) in the shared store; `rate_limited` once over. */
export async function limit(ip: string, { key, max, windowMs = 60_000, by = "ip" }: RateLimit, viewerId?: string | null): Promise<void> {
  const subject = by === "viewer" && viewerId ? `viewer:${viewerId}` : ip;
  if (!(await rateLimitStore.hit(`${subject}:${key}`, max, windowMs))) throw new AppError("rate_limited", { details: { key, by } });
}

/** The identity cookie's viewer, or null (verified: the cookie is signed). */
export function readViewer(read: HeaderRead): ServerIdentity | null {
  return readServerIdentity({ headers: { cookie: read("cookie") } });
}

/** The signed-in viewer (the identity cookie), or `sign_in`. */
export function requireViewer(read: HeaderRead): ServerIdentity {
  const viewer = readViewer(read);
  if (!viewer) throw new AppError("sign_in");
  return viewer;
}

/** The token checks' Supabase lookups, loaded only when an admin or money call needs them. */
async function authClients() {
  const [{ createBackendServiceRoleClient }, { getDb }, { resolveActor }, { resolvePledgeBacker }] = await Promise.all([
    import("@/services/backendAuthService"),
    import("@/db/client"),
    import("@/services/admin/actor"),
    import("@/services/pledges/backer"),
  ]);
  return {
    resolveActor: (authorization: string) => resolveActor(getDb, authorization),
    resolveFan: (token: string) => resolvePledgeBacker(createBackendServiceRoleClient(), token),
  };
}

const TOKEN_MIN = 20;
const TOKEN_MAX = 4096;
const tokenOf = (raw: unknown): string | null => (typeof raw === "string" && raw.length >= TOKEN_MIN && raw.length <= TOKEN_MAX ? raw : null);

/**
 * A verified caller with an address, from their deep Supabase access token (never the identity
 * cookie: the email-only login can mint it). No or a bad token is `sign_in`; no address is
 * `forbidden` (nothing can be granted to it). The Admin Hub's step (`auth: "hub"`): the hub serves
 * dLogos admins AND podcast managers, so the per-page grant is the service's (`admin.actor`).
 */
export async function requireActor(rawToken: unknown): Promise<AdminActor & { email: string }> {
  const token = tokenOf(rawToken);
  const actor = token ? await (await authClients()).resolveActor(`Bearer ${token}`) : null;
  if (!actor) throw new AppError("sign_in");
  if (!actor.email) throw new AppError("forbidden");
  return { ...actor, email: actor.email };
}

/** A dLogos admin: `requireActor`, then a dLogos address, else `forbidden`. */
export async function requireAdmin(rawToken: unknown): Promise<AdminActor & { email: string }> {
  const actor = await requireActor(rawToken);
  if (!isDLogosEmail(actor.email)) throw new AppError("forbidden");
  return actor;
}

/**
 * The fan behind a money call: their Supabase access token, verified, as their profile id
 * (`resolvePledgeBacker`). Money is never proven by the identity cookie.
 */
export async function requireFan(rawToken: unknown): Promise<string> {
  const token = tokenOf(rawToken);
  const profileId = token ? await (await authClients()).resolveFan(token) : null;
  if (!profileId) throw new AppError("sign_in");
  return profileId;
}

export type ApiKey = { header: string; env: string };

/**
 * A server-to-server caller's shared key, compared in constant time (`Bearer ` optional). A missing
 * env is a deployment bug: thrown raw, so it is reported.
 */
export function requireApiKey(read: HeaderRead, { header, env }: ApiKey): void {
  const expected = process.env[env];
  if (!expected) throw new Error(`${env} is not set`);
  const presented = (read(header.toLowerCase()) ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(presented);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new AppError("unauthorized");
}

/** `raw` through the zod schema; a failure is `invalid_input` with the field errors as details. */
export function parseInput<S extends z.ZodTypeAny>(schema: S, raw: unknown): z.infer<S> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new AppError("invalid_input", { details: { fieldErrors: parsed.error.flatten().fieldErrors, formErrors: parsed.error.flatten().formErrors } });
  return parsed.data;
}
