import { getTableName, inArray, is } from "drizzle-orm";
import { PgTable, type PgColumn } from "drizzle-orm/pg-core";
import * as tables from "@/db/schema";
import type { Db } from "@/db/client";
import type { WriteOp } from "@/services/opsRunner/client";

/**
 * Do these admin write ops touch ONLY rows of this podcast?
 *
 * An admin is trusted with every row, so the section registry's ops match updates and deletes by
 * row `id` alone. A manager is trusted with one podcast, and an id is something a request can
 * carry from anywhere, so before a manager's save goes to ops-runner every row it would touch is
 * checked to belong to `podcastId`:
 *
 * - `podcasts`: only this podcast's own row, and never an insert.
 * - `profiles`: never (a profile spans every podcast it appears on).
 * - an episode's breakdown rows (`EPISODE_CHILD_TABLES`, no `podcast_id` column): inserted and
 *   matched rows are named by `episode_id`, and every such episode must be this podcast's.
 * - any other table: inserted/upserted rows must carry this `podcast_id`, and the rows an
 *   update/merge/delete matches must all have it in the database.
 *
 * An unknown shape, or a table without `id` and `podcast_id`, answers false; a failed read throws.
 */
const EPISODE_CHILD_TABLES = new Set(["episode_takeaways", "episode_chapters", "episode_claims"]);

type Scoped = { id: PgColumn; podcastId: PgColumn };

/** The generated table named `name` when it has `id` and `podcast_id` columns. */
function scopedTable(name: string): (PgTable & Scoped) | null {
  for (const table of Object.values(tables)) {
    if (is(table, PgTable) && getTableName(table) === name) {
      const t = table as unknown as Partial<Scoped>;
      return t.id && t.podcastId ? (table as PgTable & Scoped) : null;
    }
  }
  return null;
}

export async function opsStayInPodcast(db: Db, { ops, podcastId }: { ops: WriteOp[]; podcastId: string }): Promise<boolean> {
  const idsByTable = new Map<string, Set<string>>();
  const need = (table: string, id: string) => {
    const ids = idsByTable.get(table) ?? new Set<string>();
    ids.add(id);
    idsByTable.set(table, ids);
  };

  for (const op of ops) {
    if (op.table === "profiles") return false;

    if (EPISODE_CHILD_TABLES.has(op.table)) {
      const episodeIds = op.action === "insert" || op.action === "upsert" ? op.rows.map((row) => row.episode_id) : [op.match.episode_id];
      if (!episodeIds.every((id): id is string => typeof id === "string")) return false;
      if (op.action !== "insert" && op.action !== "upsert" && Object.keys(op.match).some((k) => k !== "episode_id")) return false;
      episodeIds.forEach((id) => need("episodes", id));
      continue;
    }

    if (op.action === "insert" || op.action === "upsert") {
      if (op.table === "podcasts") return false;
      if (!op.rows.every((row) => row.podcast_id === podcastId)) return false;
      continue;
    }

    const match = op.match;
    if (op.table === "podcasts") {
      if (match.id !== podcastId) return false;
      continue;
    }
    if (match.podcast_id !== undefined) {
      if (match.podcast_id !== podcastId) return false;
      continue;
    }
    if (typeof match.id !== "string") return false;
    need(op.table, match.id);
  }

  for (const [name, ids] of Array.from(idsByTable)) {
    const table = scopedTable(name);
    if (!table) return false;
    const wanted = Array.from(ids);
    const rows = await db.select({ id: table.id, podcastId: table.podcastId }).from(table).where(inArray(table.id, wanted));
    // A missing id is refused too: the op would match nothing today, but it is not this caller's to name.
    if (rows.length !== wanted.length) return false;
    if (!rows.every((row) => row.podcastId === podcastId)) return false;
  }
  return true;
}
