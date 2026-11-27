import { getTableColumns, type InferSelectModel, type Table } from "drizzle-orm";
import { iso } from "@/services/discovery/rows";

/**
 * Drizzle rows in the shape the pledge engine was written against (PostgREST's): snake_case keys,
 * ISO timestamps. The contract mapper, the receipt builders and the consent rebuild all read a
 * pledge row by its column names, so the engine's reads hand them this shape instead of each
 * call site renaming fields.
 */
export function snakeRow<T extends Table>(table: T, row: InferSelectModel<T>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(getTableColumns(table))) {
    const value = (row as Record<string, unknown>)[key];
    out[column.name] = column.columnType === "PgTimestampString" || column.columnType === "PgTimestamp" ? iso(value) : value;
  }
  return out;
}

/** The current instant as the engine writes it. */
export const nowIso = () => new Date().toISOString();

type DriverError = { code?: string; detail?: string; message?: string; constraint?: string; constraint_name?: string; cause?: unknown };

/** The Postgres SQLSTATE of a failed statement, whichever driver threw it (Drizzle wraps the driver's error in `cause`). */
export function pgErrorCode(error: unknown): string | null {
  for (let e = error as DriverError | undefined, depth = 0; e && depth < 4; e = e.cause as DriverError | undefined, depth++) {
    if (typeof e.code === "string" && /^[0-9A-Z]{5}$/.test(e.code)) return e.code;
  }
  return null;
}

/** Everything a failed statement says about itself (detail, message, constraint), for telling two unique indexes apart. */
export function pgErrorText(error: unknown): string {
  const parts: string[] = [];
  for (let e = error as DriverError | undefined, depth = 0; e && depth < 4; e = e.cause as DriverError | undefined, depth++) {
    parts.push(e.detail ?? "", e.message ?? "", e.constraint ?? "", e.constraint_name ?? "");
  }
  return parts.join(" ");
}

export const UNIQUE_VIOLATION = "23505";
