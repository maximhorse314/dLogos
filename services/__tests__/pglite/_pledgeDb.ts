// A PGlite database for the pledge parity tests: the generated schema, plus the pledge SQL
// functions (latest definition of each, read from supabase/migrations) so a test can run the
// retired RPC and its Drizzle replacement on the same rows. Not fixtures: each test seeds its own.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { uuid_ossp } from "@electric-sql/pglite/contrib/uuid_ossp";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { drizzle } from "drizzle-orm/pglite";
import { dbSchema, type Db } from "@/db/client";
import { DEMO_SCHEMA_SQL } from "@/db/demoSchema.generated";

const MIGRATIONS = path.join(process.cwd(), "supabase", "migrations");

/** The latest `CREATE [OR REPLACE] FUNCTION public.<name>(` statement across the migrations. */
export function latestFunctionSql(name: string): string {
  const files = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
  const head = new RegExp(String.raw`create\s+(or\s+replace\s+)?function\s+(public\.)?"?${name}"?\s*\(`, "i");
  let found: string | null = null;
  for (const file of files) {
    const text = fs
      .readFileSync(path.join(MIGRATIONS, file), "utf8")
      .split("\n")
      .filter((line) => !/^\s*--/.test(line))
      .join("\n");
    let from = 0;
    for (;;) {
      const match = text.slice(from).match(head);
      if (!match || match.index === undefined) break;
      const start = from + match.index;
      const tag = text.slice(start).match(/AS\s+(\$[a-zA-Z_]*\$)/i);
      if (!tag || tag.index === undefined) break;
      const bodyStart = start + tag.index + tag[0].length;
      const bodyEnd = text.indexOf(tag[1], bodyStart);
      const end = text.indexOf(";", bodyEnd + tag[1].length);
      found = text.slice(start, end + 1).replace(/^create\s+function/i, "CREATE OR REPLACE FUNCTION");
      from = end + 1;
    }
  }
  if (!found) throw new Error(`no CREATE FUNCTION for ${name} in supabase/migrations`);
  return found;
}

/** The functions every pledge table needs to exist (a column default and a unique index's predicate). */
const TABLE_FUNCTIONS = ["default_podcast_pledge_expires_at", "pledge_counts_publicly"];

export interface PledgeTestDb {
  db: Db;
  pg: PGlite;
  /** Runs SQL and returns its rows. */
  rows: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;
  insert: (table: string, row: Record<string, unknown>) => Promise<string>;
}

export async function createPledgeTestDb(functions: string[]): Promise<PledgeTestDb> {
  const pg = new PGlite({ extensions: { uuid_ossp, pg_trgm, unaccent } });
  await pg.exec(
    "create extension if not exists \"uuid-ossp\"; create extension if not exists pg_trgm; create extension if not exists unaccent;" +
      " create schema if not exists auth; create role authenticated; create role anon; create role service_role;" +
      " set check_function_bodies = off;" +
      // `notifications."from"` defaults to `auth.uid()`: a stand-in (no session, as for every server-side
      // writer) so the generated table, and its foreign key to `auth.users`, is created with the rest.
      " create or replace function auth.uid() returns uuid language sql stable as 'select null::uuid';",
  );
  for (const name of TABLE_FUNCTIONS) await pg.exec(latestFunctionSql(name));
  for (const statement of DEMO_SCHEMA_SQL.split(/;\s*\n/)) {
    const text = statement.trim();
    if (!text) continue;
    try {
      await pg.exec(text);
    } catch {
      // A table the pledge tests never read may need a type or extension PGlite lacks.
    }
  }
  for (const name of functions) await pg.exec(latestFunctionSql(name));
  // The generated schema writes the two composite consent keys in the wrong column order
  // (drizzle-kit pull); restore the migrations' order so a consent pointer can be seeded.
  await pg.exec(`
    alter table podcast_pledges drop constraint if exists podcast_pledges_current_consent_pledge_fkey;
    alter table podcast_pledges add constraint podcast_pledges_current_consent_pledge_fkey
      foreign key (current_consent_id, id) references podcast_pledge_consents (id, pledge_id);
    alter table podcast_pledge_communications drop constraint if exists podcast_pledge_communications_consent_pledge_fkey;
    alter table podcast_pledge_communications add constraint podcast_pledge_communications_consent_pledge_fkey
      foreign key (consent_id, pledge_id) references podcast_pledge_consents (id, pledge_id);
  `);
  // No triggers here, so a NOT NULL column a trigger fills is relaxed (as db/demo.ts does).
  const { rows: required } = await pg.query<{ table_name: string; column_name: string }>(
    "select table_name, column_name from information_schema.columns where table_schema = 'public' and is_nullable = 'NO' and column_default is null and is_identity = 'NO' and table_name in ('profiles','podcasts')",
  );
  for (const r of required) {
    try {
      await pg.exec(`alter table "${r.table_name}" alter column "${r.column_name}" drop not null`);
    } catch {
      // primary keys stay
    }
  }
  const db = drizzle(pg, { schema: dbSchema }) as unknown as Db;
  const rows = async <T,>(text: string, params: unknown[] = []) => (await pg.query<T>(text, params)).rows;
  const insert = async (table: string, row: Record<string, unknown>) => {
    const full: Record<string, unknown> = { id: randomUUID(), ...row };
    const keys = Object.keys(full);
    const values = keys.map((k) => {
      const v = full[k];
      return v !== null && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v) ? JSON.stringify(v) : v;
    });
    await pg.query(`insert into "${table}" (${keys.map((k) => `"${k}"`).join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")})`, values);
    return String(full.id);
  };
  return { db, pg, rows, insert };
}

/** ISO timestamp `days` from now (negative for the past). */
export const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

/** A confirmed, active pledge row with sane money columns; override anything. */
export function pledgeRow(podcastId: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  const total = (over.total_amount_cents as number | undefined) ?? 10_000;
  const fee = (over.fee_cents as number | undefined) ?? 500;
  return {
    podcast_id: podcastId,
    status: "confirmed",
    conditional_status: "active",
    currency: "usd",
    is_public: true,
    total_amount_cents: total,
    send_now_amount_cents: 0,
    send_later_amount_cents: total,
    split_now_percent: 0,
    split_later_percent: 100,
    fee_cents: fee,
    earmark_cents: total - fee,
    expires_at: daysFromNow(30),
    created_at: daysFromNow(-5),
    ...over,
  };
}
