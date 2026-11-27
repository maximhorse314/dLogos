import { and, eq, getTableColumns, sql, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import {
  episodeChapters,
  episodeClaims,
  episodes,
  episodeTakeaways,
  nominationCatalysts,
  nominationUpdates,
  podcastEmbeddedMedia,
  podcastHosts,
  podcastNominationMetadata,
  podcasts,
  pollOptions,
  polls,
  profiles,
  topics,
} from "@/db/schema";
import { getDb } from "../../db";
import { errorMessage } from "../../errorMessage";
import type { WriteOp } from "./validate";

/**
 * THE ADMIN WRITE API'S EXECUTOR (ops-runner's own: the generic, policy-checked writes behind
 * `POST /admin/write` and the seeding legs). Ops arrive validated (`validateOperations`, against
 * `WRITE_TABLE_POLICY`) with snake_case column names; each runs as one Drizzle statement over the
 * table the policy names, and reports the rows it touched or the database's own error.
 */

export interface WriteOpResult {
  table: string;
  action: WriteOp["action"];
  items_affected: number;
  error?: string;
}

/** Every table WRITE_TABLE_POLICY allows, as its Drizzle table (writes.test pins that the two agree). */
export const WRITE_TABLES: Record<string, PgTable> = {
  polls,
  poll_options: pollOptions,
  topics,
  nomination_catalysts: nominationCatalysts,
  podcast_nomination_metadata: podcastNominationMetadata,
  podcast_embedded_media: podcastEmbeddedMedia,
  nomination_updates: nominationUpdates,
  podcasts,
  podcast_hosts: podcastHosts,
  profiles,
  episodes,
  episode_takeaways: episodeTakeaways,
  episode_chapters: episodeChapters,
  episode_claims: episodeClaims,
};

type Columns = Map<string, { key: string; column: PgColumn }>;

/** The table's columns by their database name (`podcast_id`), with the Drizzle key (`podcastId`). */
function columnsOf(table: PgTable): Columns {
  return new Map(Object.entries(getTableColumns(table)).map(([key, column]) => [column.name, { key, column: column as PgColumn }]));
}

function column(columns: Columns, name: string) {
  const found = columns.get(name);
  if (!found) throw new Error(`unknown column: ${name}`);
  return found;
}

/** A snake_case row (as the policy validated it) keyed for Drizzle. */
function toValues(columns: Columns, row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).map(([name, value]) => [column(columns, name).key, value]));
}

/** PostgREST's `.match()`: every column equal to its value. */
function matchWhere(columns: Columns, match: Record<string, unknown>): SQL {
  return and(...Object.entries(match).map(([name, value]) => eq(column(columns, name).column, value)))!;
}

async function run(op: WriteOp): Promise<number> {
  const table = WRITE_TABLES[op.table];
  if (!table) throw new Error(`no table for ${op.table}`);
  const columns = columnsOf(table);
  const id = column(columns, "id").column;
  const db = await getDb();
  // The table is chosen at run time, so its row type is too: the policy's zod schemas are the type check.
  const t = table as PgTable & Record<string, never>;

  if (op.action === "insert") {
    return (await db.insert(t).values(op.rows.map((row) => toValues(columns, row)) as never).returning({ id })).length;
  }
  if (op.action === "upsert") {
    const values = op.rows.map((row) => toValues(columns, row));
    const target = op.onConflict ? op.onConflict.split(",").map((name) => column(columns, name.trim()).column) : [id];
    const insert = db.insert(t).values(values as never);
    if (op.ignoreDuplicates) return (await insert.onConflictDoNothing({ target }).returning({ id })).length;
    // PostgREST's merge-duplicates: a conflicting row takes every column the op provided.
    const provided = [...new Set(op.rows.flatMap((row) => Object.keys(row)))];
    const set = Object.fromEntries(provided.map((name) => [column(columns, name).key, sql.raw(`excluded."${name}"`)]));
    return (await insert.onConflictDoUpdate({ target, set }).returning({ id })).length;
  }
  if (op.action === "update") {
    return (await db.update(t).set(toValues(columns, op.values) as never).where(matchWhere(columns, op.match)).returning({ id })).length;
  }
  if (op.action === "merge") {
    // Shallow JSONB merge into the row's `page_config` (the only merge target today): read, spread
    // the patch over it (top-level keys replaced or added, the rest kept), write the column back.
    // No lost-update race within a save: every page_config section of one save is one admin-write
    // job, and a job's ops run in order (queue/handlers/adminWrite.ts).
    const pageConfig = column(columns, "page_config");
    const rowId = (op.match as { id?: string }).id ?? "";
    const [current] = await db.select({ value: pageConfig.column }).from(t).where(eq(id, rowId)).limit(1);
    const merged = { ...((current?.value as Record<string, unknown> | null) ?? {}), ...op.patch };
    return (await db.update(t).set({ [pageConfig.key]: merged } as never).where(eq(id, rowId)).returning({ id })).length;
  }
  return (await db.delete(t).where(matchWhere(columns, op.match)).returning({ id })).length;
}

export async function executeOperation(op: WriteOp): Promise<WriteOpResult> {
  const base = { table: op.table, action: op.action };
  try {
    return { ...base, items_affected: await run(op) };
  } catch (err) {
    return { ...base, items_affected: 0, error: errorMessage(err) };
  }
}
