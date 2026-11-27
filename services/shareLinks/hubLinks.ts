import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { urlAliases } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { HubAliasSchema, type HubEntityRef } from "@/schemas/adminHub";
import type { HubAliasCheck, HubLink } from "@/services/admin/hub/types";
import { entityWhere, findSharedAlias, type AliasEntity } from "./aliases";

/**
 * A page's short links (`url_aliases`), as the Admin Hub's Links panel lists and edits them. The
 * caller (the hub's action) has already checked the admin may manage this page and parsed the
 * alias with `HubAliasSchema`.
 *
 * THE CHECK IS ADVISORY AND THE INSERT IS AUTHORITATIVE. Availability is read without a lock, so
 * two admins typing the same alias at once both see "free"; the UNIQUE index settles it and the
 * loser gets `alias_taken`, not a 500.
 *
 * TOGGLE AND REMOVE ARE SCOPED TO THE PAGE as well as the alias: a request naming another page's
 * link changes nothing and answers `not_found`.
 *
 * The link a stored card prints can change with any write here: the caller redraws the page's
 * cards after (its effects). See docs/features/short-links/architecture.md.
 */

const entityOf = (ref: HubEntityRef): AliasEntity => ({ kind: ref.kind, podcastId: ref.podcastId ?? null, profileId: ref.profileId ?? null });

const LINK = { id: urlAliases.id, alias: urlAliases.alias, disabled: urlAliases.disabled, createdAt: urlAliases.createdAt, source: urlAliases.source };
type LinkRow = { id: string; alias: string; disabled: boolean; createdAt: string; source: string };

const toLink = (row: LinkRow, shared: string | null): HubLink => ({
  id: row.id,
  alias: row.alias,
  disabled: row.disabled,
  createdAt: row.createdAt,
  source: row.source === "auto" ? "auto" : "admin",
  shared: row.alias === shared,
});

/** This page's links, newest first (at most 100), each marked when it is the one shares use. */
export async function listHubLinks(db: Db, { ref }: { ref: HubEntityRef }): Promise<HubLink[]> {
  const entity = entityOf(ref);
  const [rows, shared] = await Promise.all([
    db.select(LINK).from(urlAliases).where(entityWhere(entity)).orderBy(desc(urlAliases.createdAt)).limit(100),
    findSharedAlias(db, entity),
  ]);
  return rows.map((row) => toLink(row, shared));
}

/**
 * Is that alias free? It answers about the ALIAS, unique across every page, so the page does not
 * matter. A malformed candidate is "not available" with the reason (data, not an error): the
 * panel asks this as the admin types.
 */
export async function checkHubAlias(db: Db, { alias: candidate }: { alias: string }): Promise<HubAliasCheck> {
  const parsed = HubAliasSchema.safeParse(candidate);
  if (!parsed.success) return { alias: candidate.trim().toLowerCase(), available: false, reason: "format" };
  const [taken] = await db.select({ id: urlAliases.id }).from(urlAliases).where(eq(urlAliases.alias, parsed.data)).limit(1);
  return { alias: parsed.data, available: !taken, reason: taken ? "taken" : null };
}

const pgCode = (error: unknown): string | undefined => {
  const e = error as { code?: string; cause?: { code?: string } };
  return e?.code ?? e?.cause?.code;
};

/** Creates `alias` for this page. `createdBy` is the caller's `auth.users.id` (null for a wallet login). */
export async function createHubAlias(db: Db, { ref, alias, createdBy }: { ref: HubEntityRef; alias: string; createdBy: string | null }): Promise<HubLink> {
  const entity = entityOf(ref);
  let row: LinkRow | undefined;
  try {
    [row] = await db
      .insert(urlAliases)
      .values({ alias, entityType: entity.kind, podcastId: entity.podcastId, profileId: entity.profileId, createdBy })
      .returning(LINK);
  } catch (error) {
    // 23505: the UNIQUE index doing the real collision check. 23503: the page was deleted meanwhile.
    if (pgCode(error) === "23505") throw new AppError("alias_taken", { cause: error });
    if (pgCode(error) === "23503") throw new AppError("not_found", { details: { reason: "entity_missing" }, cause: error });
    throw error;
  }
  return toLink(row!, await findSharedAlias(db, entity));
}

/** Turns one of this page's links off, or back on. */
export async function setHubAliasDisabled(db: Db, { ref, alias, disabled }: { ref: HubEntityRef; alias: string; disabled: boolean }): Promise<HubLink> {
  const entity = entityOf(ref);
  const [row] = await db
    .update(urlAliases)
    .set({ disabled })
    .where(and(eq(urlAliases.alias, alias), entityWhere(entity)))
    .returning(LINK);
  if (!row) throw new AppError("not_found", { details: { reason: "not_this_pages_link" } });
  return toLink(row, await findSharedAlias(db, entity));
}

/** Removes one of this page's links. */
export async function removeHubAlias(db: Db, { ref, alias }: { ref: HubEntityRef; alias: string }): Promise<{ alias: string }> {
  const removed = await db
    .delete(urlAliases)
    .where(and(eq(urlAliases.alias, alias), entityWhere(entityOf(ref))))
    .returning({ id: urlAliases.id });
  if (!removed.length) throw new AppError("not_found", { details: { reason: "not_this_pages_link" } });
  return { alias };
}
