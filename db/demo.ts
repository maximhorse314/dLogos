import { PGlite } from "@electric-sql/pglite";
import { uuid_ossp } from "@electric-sql/pglite/contrib/uuid_ossp";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { drizzle } from "drizzle-orm/pglite";
import { FIXTURES } from "@/mocks/demo/fixtures";
import { dbSchema, type Db } from "./client";
import { DEMO_SCHEMA_SQL } from "./demoSchema.generated";

/**
 * Demo mode's database: PGlite (Postgres in WebAssembly, in process) built from the generated
 * schema's tables and loaded with the demo fixtures. Tables, keys and indexes only; no
 * triggers and no functions but the two the pledge table needs, so derived values come from the fixtures
 * (docs/features/demo-mode/playbook.md). One per process, held on `globalThis` like the demo
 * store: Next compiles routes and Server Actions into separate bundles.
 */
type Columns = Map<string, Map<string, string>>;
type DemoDatabase = { db: Db; pg: PGlite; columns: Columns };

function slot(): { ready: Promise<DemoDatabase> | null } {
  const g = globalThis as { __dlogosDemoDb?: { ready: Promise<DemoDatabase> | null } };
  g.__dlogosDemoDb ??= { ready: null };
  return g.__dlogosDemoDb;
}

function database(): Promise<DemoDatabase> {
  const s = slot();
  s.ready ??= build();
  return s.ready;
}

export async function getDemoDb(): Promise<Db> {
  return (await database()).db;
}

/** Back to the fixtures (POST /api/dev/reset): resolves once the rebuilt database is ready. */
export async function resetDemoDb(): Promise<void> {
  const s = slot();
  const old = s.ready;
  s.ready = build();
  void old?.then((d) => d.pg.close()).catch(() => undefined);
  await s.ready;
}

/**
 * The demo store's write mirror (`mocks/demo/appClient.ts`): a row written through the Supabase
 * fake (a sign-in's profile, a share) is upserted here by `id`, a deleted one removed, so the
 * Drizzle services read what the routes wrote. A table PGlite does not have is skipped.
 */
export async function mirrorDemoWrite(table: string, rows: Record<string, unknown>[], deleted: boolean): Promise<void> {
  const { pg, columns } = await database();
  const known = columns.get(table);
  if (!known) return;
  if (deleted) {
    const ids = rows.map((r) => r.id).filter((id) => id != null).map(String);
    if (known.has("id") && ids.length > 0) await pg.query(`delete from "${table}" where "id"::text = any($1)`, [ids]);
    return;
  }
  for (const row of rows) {
    const insert = insertStatement(table, row, known, known.has("id") && row.id != null);
    if (insert) await pg.query(insert.text, insert.values);
  }
}

/**
 * The two pure SQL functions `podcast_pledges` needs to exist at all: its `expires_at` default and
 * the predicate of its one-live-pledge-per-nomination unique index (copied from supabase/migrations).
 * Without them the table is skipped and every pledge read fails in demo mode.
 */
const PLEDGE_TABLE_FUNCTIONS = `
  create or replace function public.default_podcast_pledge_expires_at() returns timestamptz language sql as $$ select now() + interval '90 days' $$;
  create or replace function public.pledge_counts_publicly(p_status text, p_conditional_status text) returns boolean language sql immutable as $$
    select coalesce(p_status = 'confirmed' and p_conditional_status in ('active', 'scheduled_for_charge', 'charging', 'charged', 'failed'), false)
  $$;
`;

/**
 * The one trigger demo runs: `profiles_auto_slug` (copied from supabase/migrations/20260610100001), so a
 * profile a sign-in creates has a slug, and so a page, as in Postgres. The suffix is `md5(random())` in
 * place of pgcrypto's `gen_random_bytes`, which PGlite does not load.
 */
const PROFILE_SLUG_TRIGGER = `
  create or replace function public.generate_profile_slug(p_name text) returns text language plpgsql as $$
  declare v_base text; v_slug text; v_attempt int := 0;
  begin
    v_base := lower(unaccent(coalesce(nullif(trim(p_name), ''), 'profile')));
    v_base := regexp_replace(v_base, '[^a-z0-9]+', '-', 'g');
    v_base := regexp_replace(v_base, '^-+|-+$', '', 'g');
    if v_base = '' then v_base := 'profile'; end if;
    if length(v_base) > 50 then v_base := regexp_replace(substring(v_base from 1 for 50), '-+$', '', 'g'); end if;
    loop
      v_slug := v_base || '-' || substring(md5(random()::text), 1, 6);
      exit when not exists (select 1 from public.profiles where slug = v_slug);
      v_attempt := v_attempt + 1;
      if v_attempt > 10 then raise exception 'generate_profile_slug: no unique slug after 10 attempts for %', p_name; end if;
    end loop;
    return v_slug;
  end $$;
  create or replace function public.tg_profiles_auto_slug() returns trigger language plpgsql as $$
  begin
    if new.slug is null then
      new.slug := public.generate_profile_slug(coalesce(
        nullif(trim(coalesce(new.first_name, '') || ' ' || coalesce(new.last_name, '')), ''),
        nullif(new.username, ''),
        nullif(regexp_replace(coalesce(new.x_handle, ''), '^@', ''), ''),
        'profile'));
    end if;
    return new;
  end $$;
  create trigger profiles_auto_slug before insert on public.profiles for each row execute function public.tg_profiles_auto_slug();
`;

async function build(): Promise<DemoDatabase> {
  const pg = new PGlite({ extensions: { uuid_ossp, pg_trgm, unaccent } });
  await pg.exec(
    "create extension if not exists \"uuid-ossp\"; create extension if not exists pg_trgm; create extension if not exists unaccent;" +
      " create schema if not exists auth; create role authenticated; create role anon; create role service_role;" +
      // `notifications.from` defaults to auth.uid(): a stub, so the table exists (no session here, so null).
      " create or replace function auth.uid() returns uuid language sql as 'select null::uuid';",
  );
  await pg.exec(PLEDGE_TABLE_FUNCTIONS);
  for (const statement of DEMO_SCHEMA_SQL.split(/;\s*\n/)) {
    const sql = statement.trim();
    if (!sql) continue;
    try {
      await pg.exec(sql);
    } catch {
      // A table the demo never reads may use a type or extension PGlite lacks; skip it.
    }
  }
  await relaxTriggerFilledColumns(pg);
  await pg.exec(PROFILE_SLUG_TRIGGER);
  const columns = await readColumns(pg);
  await loadFixtures(pg, columns);
  return { db: drizzle(pg, { schema: dbSchema }) as unknown as Db, pg, columns };
}

/** No triggers run here (but `PROFILE_SLUG_TRIGGER`), so a NOT NULL column with no default (filled by a
 *  trigger in Postgres) is relaxed, or a fixture row could never be inserted. */
async function relaxTriggerFilledColumns(pg: PGlite): Promise<void> {
  const { rows } = await pg.query<{ table_name: string; column_name: string }>(
    "select table_name, column_name from information_schema.columns where table_schema = 'public' and is_nullable = 'NO' and column_default is null and is_identity = 'NO'",
  );
  for (const r of rows) {
    try {
      await pg.exec(`alter table "${r.table_name}" alter column "${r.column_name}" drop not null`);
    } catch {
      // A primary-key column stays NOT NULL; fixtures always carry their ids.
    }
  }
}

async function readColumns(pg: PGlite): Promise<Columns> {
  const { rows } = await pg.query<{ table_name: string; column_name: string; data_type: string }>(
    "select table_name, column_name, data_type from information_schema.columns where table_schema = 'public'",
  );
  const columns: Columns = new Map();
  for (const r of rows) {
    if (!columns.has(r.table_name)) columns.set(r.table_name, new Map());
    columns.get(r.table_name)!.set(r.column_name, r.data_type);
  }
  return columns;
}

/** One row as an insert (arrays native, JSON as text); `upsert` replaces the row with its `id`. */
function insertStatement(table: string, row: Record<string, unknown>, known: Map<string, string>, upsert: boolean) {
  const keys = Object.keys(row).filter((k) => known.has(k) && row[k] !== undefined);
  if (keys.length === 0) return null;
  const values = keys.map((k) => {
    const v = row[k];
    if (v === null || typeof v !== "object" || v instanceof Date) return v;
    return known.get(k) === "ARRAY" && Array.isArray(v) ? v : JSON.stringify(v);
  });
  const placeholders = keys.map((_, i) => `$${i + 1}`).join(", ");
  const updates = keys.filter((k) => k !== "id").map((k) => `"${k}" = excluded."${k}"`);
  const onConflict = upsert ? ` on conflict ("id") do ${updates.length ? `update set ${updates.join(", ")}` : "nothing"}` : "";
  return { text: `insert into "${table}" (${keys.map((k) => `"${k}"`).join(", ")}) values (${placeholders})${onConflict}`, values };
}

async function loadFixtures(pg: PGlite, columns: Columns): Promise<void> {
  // Fixtures are not in foreign-key order, so a rejected row is retried after the others land; a
  // row the real constraints still reject stays out (the demo store still serves it).
  let pending: { text: string; values: unknown[] }[] = [];
  for (const [table, fixtureRows] of Object.entries(FIXTURES)) {
    const known = columns.get(table);
    if (!known) continue;
    for (const row of fixtureRows as Record<string, unknown>[]) {
      const insert = insertStatement(table, row, known, false);
      if (insert) pending.push(insert);
    }
  }
  while (pending.length > 0) {
    const rejected: typeof pending = [];
    for (const insert of pending) {
      try {
        await pg.query(insert.text, insert.values);
      } catch {
        rejected.push(insert);
      }
    }
    if (rejected.length === pending.length) break;
    pending = rejected;
  }
}
