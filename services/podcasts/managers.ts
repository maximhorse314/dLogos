import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { podcastManagers } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import type { PodcastManager } from "./types";

/**
 * Podcast managers: the people with Admin Hub access to one podcast (`podcast_managers`), and the
 * data half of authorisation (service map X2): a write on a manager's behalf checks `canManage`
 * for the podcast the action is bound to. Addresses are stored lowercase and trimmed.
 */

/** The stored form of an address (lowercase, trimmed), or null when it is not one. */
export function normalizeManagerEmail(raw: unknown): string | null {
  const parsed = z.string().trim().toLowerCase().email().max(320).safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Does this actor manage this podcast? False without an address or a podcast (no read). */
export async function canManage(
  db: Db,
  { actor, podcastId }: { actor: { email: string | null | undefined }; podcastId: string | null | undefined },
): Promise<boolean> {
  const email = normalizeManagerEmail(actor.email);
  if (!email || !podcastId) return false;
  const [row] = await db
    .select({ id: podcastManagers.id })
    .from(podcastManagers)
    .where(and(eq(podcastManagers.podcastId, podcastId), eq(podcastManagers.email, email)))
    .limit(1);
  return Boolean(row);
}

/** Does this address manage any podcast? False without an address (no read). */
export async function managesAnyPodcast(db: Db, { email }: { email: string | null | undefined }): Promise<boolean> {
  const normalized = normalizeManagerEmail(email);
  if (!normalized) return false;
  const [row] = await db.select({ id: podcastManagers.id }).from(podcastManagers).where(eq(podcastManagers.email, normalized)).limit(1);
  return Boolean(row);
}

const columns = {
  id: podcastManagers.id,
  email: podcastManagers.email,
  addedByEmail: podcastManagers.addedByEmail,
  createdAt: podcastManagers.createdAt,
};

/** A podcast's managers, oldest grant first. */
export async function listManagers(db: Db, { podcastId }: { podcastId: string }): Promise<PodcastManager[]> {
  return db.select(columns).from(podcastManagers).where(eq(podcastManagers.podcastId, podcastId)).orderBy(asc(podcastManagers.createdAt));
}

/** The SQLSTATE of a driver error (Drizzle wraps it as `cause`). */
const pgCode = (error: unknown): string | undefined => {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

/**
 * Grant an address access to a podcast. Throws `invalid_input` (not an address),
 * `already_manager` (a grant exists) or `not_found` (the podcast is gone).
 */
export async function addManager(db: Db, input: { podcastId: string; email: unknown; addedByEmail: string }): Promise<PodcastManager> {
  const email = normalizeManagerEmail(input.email);
  if (!email) throw new AppError("invalid_input", { details: { field: "email" } });
  try {
    const [row] = await db
      .insert(podcastManagers)
      .values({ podcastId: input.podcastId, email, addedByEmail: input.addedByEmail.toLowerCase() })
      .returning(columns);
    return row;
  } catch (error) {
    if (pgCode(error) === "23505") throw new AppError("already_manager", { details: { email }, cause: error });
    if (pgCode(error) === "23503") throw new AppError("not_found", { details: { podcastId: input.podcastId }, cause: error });
    throw error;
  }
}

/**
 * Revoke a grant, scoped to the podcast as well as the address so a stale panel cannot remove
 * another show's manager. Throws `invalid_input` or `not_a_manager`.
 */
export async function removeManager(db: Db, input: { podcastId: string; email: unknown }): Promise<{ email: string }> {
  const email = normalizeManagerEmail(input.email);
  if (!email) throw new AppError("invalid_input", { details: { field: "email" } });
  const removed = await db
    .delete(podcastManagers)
    .where(and(eq(podcastManagers.podcastId, input.podcastId), eq(podcastManagers.email, email)))
    .returning({ id: podcastManagers.id });
  if (removed.length === 0) throw new AppError("not_a_manager", { details: { email } });
  return { email };
}
