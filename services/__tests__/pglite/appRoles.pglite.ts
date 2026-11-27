// The app's database roles (`20261029180000_app_database_roles.sql`) against real SQL (PGlite, a bare
// database): each caller's limits, and the same reach as `postgres` (its tables, RLS skipped as their
// owner's member). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = readFileSync(join(process.cwd(), "supabase/migrations/20261029180000_app_database_roles.sql"), "utf8");

async function migrated(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec("DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN CREATE ROLE postgres; END IF; END $$;");
  await db.exec(MIGRATION);
  return db;
}

const settings = async (db: PGlite, role: string) =>
  (await db.query<{ rolconfig: string[] }>("SELECT rolconfig FROM pg_roles WHERE rolname = $1", [role])).rows[0]?.rolconfig ?? [];

test("each role carries its caller's limits: the Next app 8 s, ops-runner 60 s", async () => {
  const db = await migrated();
  assert.deepEqual(await settings(db, "dlogos_web"), ["statement_timeout=8s", "lock_timeout=8s", "search_path=\"$user\", public, extensions"]);
  assert.deepEqual(await settings(db, "dlogos_ops"), ["statement_timeout=60s", "lock_timeout=15s", "search_path=\"$user\", public, extensions"]);
});

test("a re-run is safe: the roles exist once, with the same settings", async () => {
  const db = await migrated();
  await db.exec(MIGRATION);
  const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM pg_roles WHERE rolname IN ('dlogos_web', 'dlogos_ops')");
  assert.equal(rows[0].n, 2);
  assert.equal((await settings(db, "dlogos_web")).length, 3);
});

test("both roles reach what `postgres` owns, RLS skipped as before", async () => {
  const db = await migrated();
  await db.exec(`
    CREATE TABLE public.guarded (id int);
    ALTER TABLE public.guarded OWNER TO postgres;
    ALTER TABLE public.guarded ENABLE ROW LEVEL SECURITY;
    INSERT INTO public.guarded VALUES (1);
    CREATE ROLE outsider;
    GRANT SELECT ON public.guarded TO outsider;
  `);
  await db.exec("SET ROLE outsider");
  const hidden = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.guarded");
  assert.equal(hidden.rows[0].n, 0, "a granted role outside `postgres` is filtered: RLS is on");
  await db.exec("RESET ROLE");
  for (const role of ["dlogos_web", "dlogos_ops"]) {
    await db.exec(`SET ROLE ${role}`);
    const { rows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.guarded");
    assert.equal(rows[0].n, 1, `${role} reads the row a policy-less RLS table would hide from anyone else`);
    await db.exec("INSERT INTO public.guarded VALUES (2); DELETE FROM public.guarded WHERE id = 2; RESET ROLE");
  }
});
