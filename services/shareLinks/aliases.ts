import { and, asc, desc, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { podcasts, profiles, urlAliases } from "@/db/schema";
import type { Db } from "@/db/client";
import type { IdRef } from "@/db/bundle";
import type { AliasRow } from "@/lib/urlAliases/destination";
import type { ShareLinkKind } from "@/lib/urlAliases/shareLink";

/** A page a link belongs to: its kind and the ids it is keyed by (NULL for the half a kind lacks). */
export interface AliasEntity {
  kind: ShareLinkKind;
  podcastId: string | null;
  profileId: string | null;
}

/** A page's keys as a statement may hold them: ids, or subqueries resolved in the statement (`db/bundle.ts` IdRef). */
export interface AliasKeys {
  kind: ShareLinkKind;
  podcastId: IdRef | null;
  profileId: IdRef | null;
}

/** The rows of one page, NULL halves matched with `is null` (`= null` matches no row). */
export function entityWhere(entity: AliasKeys): SQL {
  return and(
    eq(urlAliases.entityType, entity.kind),
    entity.podcastId ? eq(urlAliases.podcastId, entity.podcastId) : isNull(urlAliases.podcastId),
    entity.profileId ? eq(urlAliases.profileId, entity.profileId) : isNull(urlAliases.profileId),
  )!;
}

/**
 * The view `share_link_aliases`'s rule, read from the table (so PGlite answers too): of a page's
 * enabled links, the newest admin one, else the auto one the first vote minted; ties by alias.
 */
const SHARED_ORDER = [desc(sql`${urlAliases.source} = 'admin'`), desc(urlAliases.createdAt), asc(urlAliases.alias)] as const;

/** The one link shares and share cards use for a page, or null when it has none. */
export async function findSharedAlias(db: Db, entity: AliasEntity): Promise<string | null> {
  const [row] = await sharedAliasQuery(db, entity);
  return row?.alias ?? null;
}

/** `findSharedAlias` as a builder, so a bundle reads the alias as a scalar subquery of its own statement. */
export function sharedAliasQuery(db: Db, entity: AliasKeys) {
  return db
    .select({ alias: urlAliases.alias })
    .from(urlAliases)
    .where(and(entityWhere(entity), eq(urlAliases.disabled, false)))
    .orderBy(...SHARED_ORDER)
    .limit(1);
}

/** A nomination's share link alias (the vote actions' attribution and the nominate flow). */
export function findNominationShareAlias(db: Db, pair: { podcastId: string; nomineeProfileId: string }): Promise<string | null> {
  return findSharedAlias(db, { kind: "nomination", podcastId: pair.podcastId, profileId: pair.nomineeProfileId });
}

/**
 * The shared alias of each page in one read: `entityKey(entity)` → alias. Pages with none are absent.
 */
export async function findSharedAliases(db: Db, entities: AliasEntity[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!entities.length) return out;
  const rows = await db
    .select({ kind: urlAliases.entityType, podcastId: urlAliases.podcastId, profileId: urlAliases.profileId, alias: urlAliases.alias })
    .from(urlAliases)
    .where(and(eq(urlAliases.disabled, false), or(...entities.map(entityWhere))))
    .orderBy(...SHARED_ORDER);
  // Ordered best first, so the first row per page is its shared alias.
  for (const row of rows) {
    const key = entityKey({ kind: row.kind as ShareLinkKind, podcastId: row.podcastId, profileId: row.profileId });
    if (!out.has(key)) out.set(key, row.alias);
  }
  return out;
}

export const entityKey = (e: AliasEntity) => `${e.kind}:${e.podcastId ?? ""}:${e.profileId ?? ""}`;

/**
 * The `/d/<alias>` short link's one read: the alias row with the slugs its destination is derived
 * from (`lib/urlAliases/destination`). `alias` is already trimmed and lowercased (the table holds
 * lowercase only).
 */
export async function findAlias(db: Db, alias: string): Promise<AliasRow | null> {
  const [row] = await db
    .select({
      entityType: urlAliases.entityType,
      disabled: urlAliases.disabled,
      podcastSlug: podcasts.slug,
      podcastId: podcasts.id,
      profileSlug: profiles.slug,
      profileId: profiles.id,
    })
    .from(urlAliases)
    .leftJoin(podcasts, eq(urlAliases.podcastId, podcasts.id))
    .leftJoin(profiles, eq(urlAliases.profileId, profiles.id))
    .where(eq(urlAliases.alias, alias))
    .limit(1);
  if (!row) return null;
  return {
    entity_type: row.entityType as AliasRow["entity_type"],
    disabled: row.disabled,
    podcast: row.podcastId ? { slug: row.podcastSlug } : null,
    profile: row.profileId ? { slug: row.profileSlug } : null,
  };
}
