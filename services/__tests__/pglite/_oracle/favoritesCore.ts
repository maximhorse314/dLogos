// FROZEN ORACLE (2026-10-20, base 27a535fe0): the pre-refactor implementation, kept only so the parity test
// (nominationLiveParity.pglite.ts) proves the refactored reads return the same bytes. Never import it from app code.
import { and, desc, eq, lt, or, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";

/**
 * THE FAVORITES CORE (service map §3.12, J10). A fan's favourite is one row in one of three tables
 * (podcasts, speakers, nominations). Which table, and which columns name the favourite's target,
 * is a `FavoriteSpec`: data, fixed by each variant, never a `kind` switch. Adding and removing
 * are idempotent: "already a favourite" and "was not one" are outcomes (`isNew`, `removed`), not
 * errors.
 */

/** A favourites table: an id, the fan's `profile_id` and when the row was made. */
export type FavoriteTable = PgTable & { id: PgColumn; profileId: PgColumn; createdAt: PgColumn };

export interface FavoriteSpec<T extends FavoriteTable, K extends string> {
  table: T;
  /** The target's key columns, by their insert property (`podcastId`, `nomineeProfileId`). */
  keys: Record<K, PgColumn>;
}

export interface FavoriteRef<K extends string> {
  profileId: string;
  target: Record<K, string>;
}

function whereFavorite<T extends FavoriteTable, K extends string>(spec: FavoriteSpec<T, K>, { profileId, target }: FavoriteRef<K>): SQL {
  const keys = Object.entries(spec.keys) as [K, PgColumn][];
  return and(eq(spec.table.profileId, profileId), ...keys.map(([key, column]) => eq(column, target[key])))!;
}

/** The SQLSTATE of a driver error (Drizzle wraps it as `cause`). */
const pgCode = (error: unknown): string | undefined => {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

/** The fan's favourite row for this target, or null. */
export async function getFavorite<T extends FavoriteTable, K extends string>(db: Db, spec: FavoriteSpec<T, K>, ref: FavoriteRef<K>): Promise<T["$inferSelect"] | null> {
  const [row] = await db.select().from(spec.table as PgTable).where(whereFavorite(spec, ref)).limit(1);
  return (row as T["$inferSelect"] | undefined) ?? null;
}

/**
 * Make the favourite, or find it. `extra` holds the table's other columns (a speaker's handle and
 * comment). Throws `not_found` when the target no longer exists (a foreign key), `conflict` when
 * another unique key holds a different row.
 */
export async function addFavorite<T extends FavoriteTable, K extends string>(
  db: Db,
  spec: FavoriteSpec<T, K>,
  ref: FavoriteRef<K> & { extra?: Record<string, unknown> },
): Promise<{ favorite: T["$inferSelect"]; isNew: boolean }> {
  let created: T["$inferSelect"] | undefined;
  try {
    [created] = (await db
      .insert(spec.table as PgTable)
      .values({ ...ref.extra, ...ref.target, profileId: ref.profileId } as never)
      .onConflictDoNothing()
      .returning()) as T["$inferSelect"][];
  } catch (error) {
    if (pgCode(error) === "23503") throw new AppError("not_found", { details: { target: ref.target }, cause: error });
    throw error;
  }
  if (created) return { favorite: created, isNew: true };
  const existing = await getFavorite(db, spec, ref);
  if (!existing) throw new AppError("conflict", { details: { target: ref.target } });
  return { favorite: existing, isNew: false };
}

/** Remove the favourite; `removed: false` when it was not one. */
export async function removeFavorite<T extends FavoriteTable, K extends string>(
  db: Db,
  spec: FavoriteSpec<T, K>,
  ref: FavoriteRef<K>,
): Promise<{ removed: boolean; favorite: T["$inferSelect"] | null }> {
  const [row] = (await db.delete(spec.table as PgTable).where(whereFavorite(spec, ref)).returning()) as T["$inferSelect"][];
  return { removed: Boolean(row), favorite: row ?? null };
}

/** An opaque keyset cursor: the last row's `created_at` and id. */
const cursorOf = (row: { createdAt: string; id: string }) => `${row.createdAt}|${row.id}`;

/**
 * The fan's favourites in one table, newest first, `limit` rows after `cursor` (keyset, never an
 * offset). The variants read what each row names (the show, the person) for exactly this page.
 */
export async function listFavorites<T extends FavoriteTable, K extends string>(
  db: Db,
  spec: FavoriteSpec<T, K>,
  { profileId, limit, cursor }: { profileId: string; limit: number; cursor?: string | null },
): Promise<{ rows: T["$inferSelect"][]; nextCursor: string | null }> {
  const t = spec.table;
  let where: SQL = eq(t.profileId, profileId);
  if (cursor) {
    const at = cursor.lastIndexOf("|");
    const [createdAt, id] = [cursor.slice(0, at), cursor.slice(at + 1)];
    if (createdAt && id) where = and(where, or(lt(t.createdAt, createdAt), and(eq(t.createdAt, createdAt), lt(t.id, id))))!;
  }
  const rows = (await db
    .select()
    .from(t as PgTable)
    .where(where)
    .orderBy(desc(t.createdAt), desc(t.id))
    .limit(limit)) as (T["$inferSelect"] & { createdAt: string; id: string })[];
  return { rows, nextCursor: rows.length === limit ? cursorOf(rows[rows.length - 1]) : null };
}
