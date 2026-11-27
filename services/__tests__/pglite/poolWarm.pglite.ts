// The live pool's warm-up (`db/pool.ts` `warmConnections`, `warmsOnUse`, `warmOnBoot`; `db/client.ts` `warmPool`; `instrumentation.ts`
// `register`) against real connections: PGlite over TCP (`_wire.ts`). A cold pool pays connection
// setup inside its first wave; warming opens the pool's slots in the background before it, never
// blocks or fails a request, never changes the pool's size, and never connects in demo mode, under a
// test runner or while a deploy prerenders.
// `npm run test:pglite`; each file runs in its own process.
import { after, afterEach, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, connect, type Server } from "node:net";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, getDb, getProxyDb, KEEP_OPEN, markProxyProcess, poolOptions, STALE_AFTER_MS, WARM_BACKOFF_MS, warmOnBoot, warmPool, warmsOnUse, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { register } from "@/instrumentation";
import { serveOverTcp } from "./_wire";

let url: string;
let stop: () => Promise<void>;
const pools: Pool[] = [];
const LIVE = Symbol.for("dlogos.db.live");
const slot = () => (globalThis as { [LIVE]?: { pool: Pool; db?: Db; warm: boolean; usedAt: number } })[LIVE];
const poolOf = (db: Db) => (db as unknown as { $client: Pool }).$client;
const open = (target: string) => {
  const db = connectLive(target);
  pools.push(poolOf(db));
  return db;
};
const settled = async (pool: Pool) => {
  for (let i = 0; i < 200 && pool.idleCount < pool.totalCount; i++) await new Promise((r) => setTimeout(r, 10));
};
// NODE_ENV is typed read-only; the tests set it like any other variable.
const env = process.env as Record<string, string | undefined>;
const ENV = ["DEMO_MODE", "NEXT_PUBLIC_DEMO_MODE", "DATABASE_URL_POOLER", "NODE_ENV", "NEXT_PHASE", "NEXT_RUNTIME", "VERCEL_ENV"] as const;
const saved = Object.fromEntries(ENV.map((k) => [k, env[k]]));

before(async () => {
  const demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  url = served.url;
  stop = served.close;
});

afterEach(async () => {
  const live = slot();
  if (live) {
    pools.push(live.pool);
    delete (globalThis as { [LIVE]?: unknown })[LIVE];
  }
  for (const k of ENV) {
    if (saved[k] === undefined) delete env[k];
    else env[k] = saved[k];
  }
});

after(async () => {
  await Promise.all(pools.map((p) => p.end().catch(() => undefined)));
  await stop();
});

test("warmPool opens every slot in the background; the first wave then opens no connection of its own", async () => {
  const db = open(url);
  const pool = poolOf(db);
  let connects = 0;
  pool.on("connect", () => connects++);
  const max = pool.options.max ?? 0;
  assert.equal(warmPool(db), undefined, "returns at once, nothing to await");
  assert.equal(pool.totalCount, max, "every slot is connecting");
  await settled(pool);
  assert.equal(connects, max);
  await Promise.all(Array.from({ length: max }, (_, i) => pool.query(`select ${i} as n`)));
  assert.equal(connects, max, "the wave ran on the warm connections");
});

test("the pool's size is unchanged: a warm-up never opens more than max, and an open or opening pool is left alone", async () => {
  assert.equal(poolOptions("postgres://u:p@h:6543/postgres").max, 10);
  assert.equal(poolOptions("postgres://u:p@h:5432/postgres").max, 5);
  assert.equal(poolOptions("postgres://u:p@h:6543/postgres", "production").min, KEEP_OPEN, "production's transaction pooler keeps the first wave's connections open");
  assert.equal(poolOptions("postgres://u:p@h:5432/postgres", "production").min, undefined, "ops-runner's session pooler keeps none");
  const db = open(url);
  const pool = poolOf(db);
  warmPool(db, 50);
  assert.equal(pool.totalCount, pool.options.max, "capped at the pool's max");
  await settled(pool);
  const other = open(url);
  await poolOf(other).query("select 1");
  warmPool(other);
  assert.equal(poolOf(other).totalCount, 1, "a pool with a connection open is not warmed again");
});

test("a failed warm-up never fails a request: logged once, nothing unhandled, the next query connects as usual", async () => {
  // A port nothing listens on yet: every warm connect is refused.
  const reserve: Server = createServer();
  await new Promise<void>((resolve) => reserve.listen(0, "127.0.0.1", resolve));
  const { port } = reserve.address() as { port: number };
  await new Promise<void>((resolve) => reserve.close(() => resolve()));
  const target = new URL(url);
  const db = open(`postgres://postgres@127.0.0.1:${port}/postgres`);
  const warnings: unknown[][] = [];
  const unhandled: unknown[] = [];
  const warn = console.warn;
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  console.warn = (...args: unknown[]) => void warnings.push(args);
  process.on("unhandledRejection", onUnhandled);
  let forward: Server | null = null;
  try {
    warmPool(db);
    for (let i = 0; i < 200 && poolOf(db).totalCount > 0; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(poolOf(db).totalCount, 0, "the refused connects left the pool");
    assert.equal(warnings.length, 1, "logged once");
    assert.match(String(warnings[0][0]), /\[db\] warm-up connect failed/);
    // The database comes up on that port: the request's own query connects and answers.
    forward = createServer((socket) => {
      const upstream = connect(Number(target.port), target.hostname);
      socket.pipe(upstream).pipe(socket);
      socket.on("error", () => upstream.destroy());
      upstream.on("error", () => socket.destroy());
    });
    await new Promise<void>((resolve) => forward!.listen(port, "127.0.0.1", resolve));
    const { rows } = await poolOf(db).query("select 7 as seven");
    assert.equal(rows[0].seven, 7);
    assert.deepEqual(unhandled, [], "no unhandled rejection");
  } finally {
    console.warn = warn;
    process.off("unhandledRejection", onUnhandled);
    await poolOf(db).end().catch(() => undefined);
    pools.splice(pools.indexOf(poolOf(db)), 1);
    if (forward) await new Promise<void>((resolve) => forward!.close(() => resolve()));
  }
});

test("only the transaction pooler warms on use, never under a test runner or while a deploy prerenders", () => {
  env.NODE_ENV = "production";
  delete env.NEXT_PHASE;
  assert.equal(warmsOnUse("postgres://u:p@aws-0-us-west-1.pooler.supabase.com:6543/postgres"), true);
  assert.equal(warmsOnUse("postgres://u:p@aws-0-us-west-1.pooler.supabase.com:5432/postgres"), false, "ops-runner's session pooler");
  assert.equal(warmsOnUse("not a url"), false);
  env.NEXT_PHASE = "phase-production-build";
  assert.equal(warmsOnUse("postgres://u:p@h:6543/postgres"), false, "build-time prerender");
  delete env.NEXT_PHASE;
  env.NODE_ENV = "test";
  assert.equal(warmsOnUse("postgres://u:p@h:6543/postgres"), false, "a test runner");
});

test("demo mode opens no connection: neither register() nor getDb() builds the live client", async () => {
  env.DEMO_MODE = "1";
  env.DATABASE_URL_POOLER = "postgres://u:p@127.0.0.1:6543/postgres";
  env.NEXT_RUNTIME = "nodejs";
  env.NODE_ENV = "production";
  register();
  warmOnBoot();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(slot(), undefined, "no live client");
  assert.equal(await getDb(), await getDemoDb(), "getDb is PGlite");
  assert.equal(slot(), undefined);
});

test("under a test runner getDb() builds the live client but opens no connection", async () => {
  delete env.DEMO_MODE;
  delete env.NEXT_PUBLIC_DEMO_MODE;
  env.NODE_ENV = "test";
  env.DATABASE_URL_POOLER = "postgres://u:p@127.0.0.1:6543/postgres";
  env.NEXT_RUNTIME = "nodejs";
  register();
  await new Promise((r) => setTimeout(r, 50));
  const live = slot();
  assert.ok(live, "register() opened the pool");
  assert.equal(live.db, undefined, "register() never builds the Drizzle client (its graph would evaluate the schema twice)");
  const db = await getDb();
  assert.equal(poolOf(db), live.pool, "one pool per process: getDb wraps the one register() opened");
  assert.equal(await getDb(), db, "and makes its client once");
  assert.equal(live.pool.totalCount, 0, "and opened no connection");
});

test("register() outside the Node runtime does nothing", async () => {
  delete env.DEMO_MODE;
  env.DATABASE_URL_POOLER = url;
  env.NEXT_RUNTIME = "edge";
  register();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(slot(), undefined);
});

test("a pool unused past STALE_AFTER_MS is replaced before use, and the old one closed; a used one is kept", async () => {
  delete env.DEMO_MODE;
  delete env.NEXT_PUBLIC_DEMO_MODE;
  env.NODE_ENV = "test";
  env.DATABASE_URL_POOLER = url;
  const first = await getDb();
  await poolOf(first).query("select 1");
  const live = slot()!;
  live.warm = true; // as on the transaction pooler
  assert.equal(await getDb(), first, "used just now: kept");
  live.usedAt -= STALE_AFTER_MS + 1;
  const fresh = await getDb();
  assert.notEqual(fresh, first, "replaced");
  assert.equal(slot()!.db, fresh);
  assert.equal(slot()!.pool, poolOf(fresh));
  for (let i = 0; i < 100 && !poolOf(first).ended; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(poolOf(first).ended, true, "the old pool is closed");
  const { rows } = await poolOf(fresh).query("select 2 as two");
  assert.equal(rows[0].two, 2, "the new pool answers");
});

test("only the production deployment keeps connections open: every preview shares the staging pooler", () => {
  const app = "postgres://u:p@aws-0-us-west-1.pooler.supabase.com:6543/postgres";
  assert.equal(poolOptions(app, "production").min, KEEP_OPEN);
  for (const deployment of ["preview", "development", undefined]) {
    const options = poolOptions(app, deployment);
    assert.equal(options.min, undefined, `${deployment ?? "no VERCEL_ENV"}: none kept open`);
    assert.equal(options.max, 10, "the pool's size is the same everywhere");
  }
  env.VERCEL_ENV = "production";
  assert.equal(poolOptions(app).min, KEEP_OPEN, "read from VERCEL_ENV by default");
  env.VERCEL_ENV = "preview";
  assert.equal(poolOptions(app).min, undefined);
});

/**
 * A pooler at its client limit, as Supavisor answers it (measured on the staging pooler, 2026-10-21):
 * the startup gets a FATAL `EMAXCONN`. The first `refuse` connections are refused, the rest are piped
 * to PGlite.
 */
async function fullPooler(refuse: number) {
  const target = new URL(url);
  const field = (code: string, text: string) => Buffer.concat([Buffer.from(code), Buffer.from(text), Buffer.from([0])]);
  const body = Buffer.concat([field("S", "FATAL"), field("V", "FATAL"), field("C", "XX000"), field("M", "(EMAXCONN) max client connections reached, limit: 200"), Buffer.from([0])]);
  const length = Buffer.alloc(4);
  length.writeInt32BE(body.length + 4);
  const refusal = Buffer.concat([Buffer.from("E"), length, body]);
  let seen = 0;
  const server = createServer((socket) => {
    seen++;
    socket.on("error", () => undefined);
    if (seen <= refuse) {
      // A finite `refuse` answers once all of them have arrived, so the next connection is the first let through.
      const answer = () => (seen >= refuse || !Number.isFinite(refuse) ? socket.end(refusal) : setTimeout(answer, 5));
      socket.once("data", answer);
      return;
    }
    const upstream = connect(Number(target.port), target.hostname);
    socket.pipe(upstream).pipe(socket);
    upstream.on("error", () => socket.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  return {
    url: `postgres://postgres@127.0.0.1:${port}/postgres`,
    seen: () => seen,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

const quietWarnings = () => {
  const warnings: unknown[][] = [];
  const warn = console.warn;
  console.warn = (...args: unknown[]) => void warnings.push(args);
  return { warnings, restore: () => (console.warn = warn) };
};
const emptied = async (pool: Pool) => {
  for (let i = 0; i < 300 && pool.totalCount > 0; i++) await new Promise((r) => setTimeout(r, 10));
};

test("a full pooler (EMAXCONN): the warm-up backs off instead of opening every slot again on each read", async () => {
  const pooler = await fullPooler(Infinity);
  const db = open(pooler.url);
  const pool = poolOf(db);
  const log = quietWarnings();
  try {
    warmPool(db);
    await emptied(pool);
    assert.equal(pooler.seen(), pool.options.max, "one try per slot");
    assert.equal(log.warnings.length, 1, "logged once");
    assert.match(String(log.warnings[0][1]), /EMAXCONN/);
    warmPool(db);
    warmPool(db);
    assert.equal(pool.totalCount, 0, "within the back-off nothing is opened");
    assert.equal(pooler.seen(), pool.options.max);
    const realNow = performance.now.bind(performance);
    const later = mock.method(performance, "now", () => realNow() + WARM_BACKOFF_MS + 1);
    try {
      warmPool(db);
      assert.equal(pool.totalCount, pool.options.max, "after the back-off it warms again");
    } finally {
      later.mock.restore();
    }
    await emptied(pool);
  } finally {
    log.restore();
    await pooler.close();
  }
});

test("a read that meets EMAXCONN fails once (no retry); a failed warm connect never fails a read", async () => {
  // Every connection refused: the read's own connect is refused once, and the read rejects with it
  // (the loader degrades and logs, as for any failed read).
  const full = await fullPooler(Infinity);
  const log = quietWarnings();
  try {
    const db = open(full.url);
    await assert.rejects(poolOf(db).query("select 1"), /EMAXCONN/);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(full.seen(), 1, "one connection attempt, no retry");
  } finally {
    await full.close();
  }
  // The pooler refuses every warm-up connect (the test pool's size: its port is not 6543), then has
  // room: a read queued behind them opens its own connection and answers.
  const pooler = await fullPooler(poolOptions("postgres://u@127.0.0.1:1/postgres").max);
  try {
    const db = open(pooler.url);
    const pool = poolOf(db);
    warmPool(db);
    assert.equal(pool.totalCount, pool.options.max, "every slot connecting");
    const { rows } = await pool.query("select 5 as five");
    assert.equal(rows[0].five, 5, "the read waited for a slot, then connected on its own");
    assert.equal(pooler.seen(), pool.options.max + 1);
  } finally {
    log.restore();
    await pooler.close();
  }
});

test("the proxy reads on one connection: never warmed, none kept open, and its process never warms the pages' pool", async () => {
  const PROXY = Symbol.for("dlogos.db.proxy");
  const PROXY_PROCESS = Symbol.for("dlogos.db.proxyProcess");
  const g = globalThis as { [PROXY]?: Db; [PROXY_PROCESS]?: boolean };
  delete env.DEMO_MODE;
  delete env.NEXT_PUBLIC_DEMO_MODE;
  env.NODE_ENV = "production";
  env.VERCEL_ENV = "production";
  env.NEXT_RUNTIME = "nodejs";
  try {
    // On the transaction pooler in production, where the pages' pool warms 10 and keeps them.
    env.DATABASE_URL_POOLER = "postgres://u:p@127.0.0.1:6543/postgres";
    markProxyProcess();
    register();
    warmOnBoot();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(slot(), undefined, "no pages' pool in the proxy's process");
    // Its own client: one connection at most, none kept, never warmed (PGlite over TCP here).
    env.DATABASE_URL_POOLER = url;
    const db = await getProxyDb();
    assert.equal(await getProxyDb(), db, "one per process");
    const pool = poolOf(db);
    pools.push(pool);
    assert.equal(pool.totalCount, 0, "nothing opened before a read");
    assert.equal(pool.options.max, 1);
    assert.equal(pool.options.min, 0, "none kept open");
    assert.equal(pool.options.idleTimeoutMillis, 5_000, "the idle one closes after 5 s");
    const answers = await Promise.all([1, 2, 3].map((n) => pool.query(`select ${n} as n`)));
    assert.deepEqual(answers.map((a) => a.rows[0].n), [1, 2, 3], "reads queue on the one connection");
    assert.equal(pool.totalCount, 1);
    assert.equal(slot(), undefined, "and the pages' pool was never built");
  } finally {
    delete g[PROXY];
    delete g[PROXY_PROCESS];
  }
});
