import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import type { HubEntityRef } from "@/schemas/adminHub";
import { isStaffEmail } from "@/services/profiles/identity";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { canManage, managesAnyPodcast, type HubViewer } from "@/services/podcasts";

/**
 * WHO IS CALLING AN ADMIN OPERATION, AND WHAT THEY MAY DO (service map X2, `admin.actor`).
 *
 * - `resolveActor`: the verified caller behind a DEEP token (a Supabase access token, or our custom
 *   JWT for a wallet login), never the identity cookie (the email-only login can mint it). `guard`'s
 *   `admin` and `hub` steps call it.
 * - `hubRole` / `requireHubRole`: the per-page grant every hub service checks through the actor: a
 *   dLogos address is "admin", a `podcast_managers` row on the page's podcast is "manager".
 */

export interface AdminActor {
  /** The caller's email, when known. An admin is a dLogos address. */
  email: string | undefined;
  /** `auth.users.id`, for the columns that record who did something; null for a wallet login. */
  userId: string | null;
}

/** The verified caller `guard` hands a hub service: an address is always known. */
export type HubActor = AdminActor & { email: string };

/**
 * The verified caller behind `authorization` (`Bearer <token>`), or null when the token is missing
 * or does not verify. The caller's email is read from `profiles` when the token carries none. `db`
 * may be a getter (`getDb`), called only for that read: a refused token never opens a connection.
 */
export async function resolveActor(db: Db | (() => Promise<Db>), authorization: string | undefined): Promise<AdminActor | null> {
  let ids: { supabaseUserId?: string; email?: string };
  try {
    const request = { headers: { authorization } } as unknown as Parameters<typeof getDeepAuthUserIds>[0];
    ids = (await getDeepAuthUserIds(request)) as typeof ids;
  } catch {
    return null;
  }
  if (ids.email) return { email: ids.email, userId: ids.supabaseUserId ?? null };
  if (!ids.supabaseUserId) return { email: undefined, userId: null };
  const conn = typeof db === "function" ? await db() : db;
  const [row] = await conn.select({ email: profiles.email }).from(profiles).where(eq(profiles.supabaseUserId, ids.supabaseUserId)).limit(1);
  return { email: row?.email ?? undefined, userId: ids.supabaseUserId };
}

/**
 * `podcastId` for an operation that names no page: pass a manager of any podcast. A symbol, so no
 * request string can ever equal it.
 */
export const ANY_PODCAST: unique symbol = Symbol("any podcast");
export type PodcastTarget = string | null | undefined | typeof ANY_PODCAST;

/**
 * Who this caller is to a page's hub: "admin" for a dLogos address, "manager" for a
 * `podcast_managers` row on the target podcast, else null. `ANY_PODCAST` asks whether they manage
 * any podcast at all; no target (a speaker page) is never a manager's.
 */
export async function hubRole(db: Db, input: { actor: Pick<AdminActor, "email">; podcastId: PodcastTarget }): Promise<HubViewer | null> {
  const { email } = input.actor;
  if (!email) return null;
  if (isStaffEmail(email)) return "admin";
  const { podcastId } = input;
  const granted = podcastId === ANY_PODCAST ? await managesAnyPodcast(db, { email }) : await canManage(db, { actor: { email }, podcastId: podcastId ?? null });
  return granted ? "manager" : null;
}

/** `hubRole`, or `forbidden`: the check every hub service runs first. */
export async function requireHubRole(db: Db, input: { actor: Pick<AdminActor, "email">; podcastId: PodcastTarget }): Promise<HubViewer> {
  const role = await hubRole(db, input);
  if (!role) throw new AppError("forbidden", { details: { reason: "not_this_page" } });
  return role;
}

/** dLogos admins only (prompts, the CTA, posting to X): a service that serves only them checks it too. */
export function requireDlogosAdmin(actor: Pick<AdminActor, "email">): void {
  if (!isStaffEmail(actor.email)) throw new AppError("forbidden", { details: { reason: "not_admin" } });
}

/**
 * The podcast a manager's grant is checked against: the ref's podcast for a podcast or nomination
 * page, none for a speaker page (a profile is not one show's to manage).
 */
export function managedPodcastId(ref: HubEntityRef | null): string | null {
  return ref && ref.kind !== "speaker" ? ref.podcastId ?? null : null;
}
