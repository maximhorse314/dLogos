import { Column, is, sql, type SQL, type SQLWrapper, type WithSubquery } from "drizzle-orm";
import { PgBigInt64, PgDate, PgNumeric, PgNumericBigInt, PgTimestamp, PgTimestampString } from "drizzle-orm/pg-core";
import type { Db } from "./client";

/**
 * BUILDERS, RUNNERS AND ONE-STATEMENT BUNDLES (docs/playbooks/services.md §4).
 *
 * - A list or read rule (scope, filters, sort, page, redaction) is written once, by the service that
 *   owns the table, as `<thing>Query(db, input)`: an UNAWAITED Drizzle select, mapped by `to<Thing>Row(raw)`.
 *   Built in two steps so only the page's rows pay for joins and JSON: an inner select of the narrow
 *   sort keys and ids with `where`, `order by` and `limit` (no window: Postgres keeps a top-N sort over
 *   an index), then the outer select joining what the row shows over those rows only. The total is
 *   `countOf(table, where)`: an uncorrelated count over the same `where`, run once (an InitPlan),
 *   index-only where an index fits, on every row as `total`.
 * - Its runner `list<Thing>(db, input)` awaits it once (one statement) and maps the rows; the total is
 *   on row 0 (`pageOf`). A page past the end has no row to carry it: that runner alone counts again.
 * - A bundle (one region of a page) is ONE statement: `runBundle(db, { a: jsonRows(qA), b: jsonOne(qB) },
 *   ctes)`, each column mapped with the same `to<Thing>Row`. A step that reads another's rows (the money
 *   flags over a supporters page) takes it as a CTE (`db.$with(...)`).
 *
 * A raw row must read the same awaited and inside JSON, so the mapper sees one shape: select columns
 * through `jsonFields` (aliased by their JSON key, string-mode timestamps and numerics as the driver's
 * text), or build the row in SQL with `jsonObject` under `rowColumns`. Trap: an awaited row is keyed by
 * the select's field KEYS, a JSON row by the SQL ALIASES; keep every key equal to its alias
 * (`{ media_total: sql\`...\`.as("media_total") }`). Numbers that Postgres returns as `bigint`
 * (`count(*)`) come back awaited as strings and inside JSON as numbers: `Number()` them in the mapper.
 */

type JsonInput = Column | SQL | SQL.Aliased;

/**
 * An id a builder filters on: a value the caller holds, or an expression the statement resolves itself
 * (a page bundle keyed by slugs reads `(select … from pair)`, the ids it looks up in its own CTE), so a
 * page's reads need not wait for another read's ids.
 */
export type IdRef = string | SQL;

/**
 * One value as a plain select returns it through Drizzle, also inside JSON: a string-mode timestamp keeps
 * Postgres's text (`2026-10-20 12:17:45.612+00`, not JSON's ISO form) and a string-mode numeric its
 * digits. Date-mode and bigint-mode columns have no JSON twin; read them as a string or number.
 */
export function jsonValue(value: JsonInput): SQL {
  if (!is(value, Column)) return sql`${value}`;
  if (is(value, PgTimestampString) || is(value, PgNumeric)) return sql`${value}::text`;
  if (is(value, PgTimestamp) || is(value, PgDate) || is(value, PgBigInt64) || is(value, PgNumericBigInt)) {
    throw new Error(`[db/bundle] ${value.name}: a date- or bigint-mode column has no JSON form; select it as text`);
  }
  return sql`${value}`;
}

/** A timestamp as JavaScript's `toISOString()` writes it (`2026-10-20T06:17:45.612Z`), for rows whose contract is ISO. */
export function isoText(value: Column | SQL): SQL<string | null> {
  return sql<string | null>`to_char(${value} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
}

/** `json_build_object` with the keys in this order (JSON keeps them; `jsonb` would sort them). */
export function jsonObject(fields: Record<string, JsonInput>): SQL {
  const pairs = Object.entries(fields).map(([key, value]) => sql`${sql.raw(`'${key.replace(/'/g, "''")}'`)}, ${jsonValue(value)}`);
  return sql`json_build_object(${sql.join(pairs, sql`, `)})`;
}

/** Flat select columns, each aliased by its JSON key and JSON-safe (`jsonValue`): awaited or in `jsonRows`, the same row. */
export function jsonFields<T extends Record<string, JsonInput>>(fields: T): { [K in keyof T]: SQL.Aliased<unknown> } {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, jsonValue(value).as(key)])) as { [K in keyof T]: SQL.Aliased<unknown> };
}

/** A list's size: `count(*)` over the same `where`, as a scalar subquery the statement runs once. */
export function countOf(table: SQLWrapper, where: SQL | undefined): SQL<number> {
  return sql<number>`(select count(*) from ${table}${where ? sql` where ${where}` : sql``})`;
}

/**
 * The outer select of a builder whose row is one JSON object (`jsonObject`, nested parts and redaction
 * in SQL): the row, its position in `order` (over the page's rows only; the outer `order by` is the same,
 * on the inner select's sort keys) and, for a paged list, the total (`countOf`).
 */
export function rowColumns(row: SQL, order: SQL[], total?: SQL<number>) {
  return {
    row: row.as("row"),
    n: sql<number>`row_number() over (order by ${sql.join(order, sql`, `)})`.as("n"),
    ...(total ? { total: total.as("total") } : {}),
  };
}

/** A builder's rows as one JSON array, in `orderBy` (columns of the subquery as `s.<alias>`); `rowColumns` builders order by `s.n`. */
export function jsonRows<T = Record<string, unknown>>(subquery: SQLWrapper, orderBy?: SQL): SQL<T[]> {
  return sql<T[]>`(select coalesce(json_agg(to_json(s)${orderBy ? sql` order by ${orderBy}` : sql``}), '[]'::json) from ${subquery} s)`;
}

/** A builder's first row as one JSON object, or null. */
export function jsonOne<T = Record<string, unknown>>(subquery: SQLWrapper): SQL<T | null> {
  return sql<T | null>`(select to_json(s) from ${subquery} s limit 1)`;
}

/** The `from` of a statement that is all scalar subqueries. */
export const oneRow = sql`(select 1) as one`;

/** A bundle: these columns (`jsonRows`, `jsonOne`, scalar subqueries) in ONE statement, reading `ctes` by name. */
export async function runBundle<T extends Record<string, SQL | SQL.Aliased>>(db: Db, columns: T, ctes: WithSubquery[] = []) {
  const [row] = await (ctes.length ? db.with(...ctes).select(columns) : db.select(columns)).from(oneRow);
  return row;
}

/** One page of a list: its rows, in order, and how many rows the list holds. */
export interface ListPage<T> {
  rows: T[];
  total: number;
}

/** Raw builder rows as a page: each mapped, the total from row 0 (0 for an empty first page). */
export function pageOf<R extends { total?: unknown }, T>(raws: R[], toRow: (raw: R) => T): ListPage<T> {
  return { rows: raws.map(toRow), total: Number(raws[0]?.total ?? 0) };
}

/** The row of a `rowColumns` builder. */
export const rowOf = <T>(raw: { row: unknown }) => raw.row as T;
