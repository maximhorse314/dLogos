import { attachDatabasePool } from "@vercel/functions";
import { Pool, type PoolClient, type QueryResult } from "pg";
import { isDemoMode } from "@/mocks/demo/flags";

/**
 * The live connection pool, without Drizzle: what `instrumentation.ts` `register()` needs to start
 * connecting. `db/client.ts` wraps this pool in Drizzle on the first `getDb()`. Kept apart because
 * Next compiles the instrumentation hook into its own module graph: importing `db/client` there
 * evaluated Drizzle, `db/schema` and `db/relations` a second time on every cold instance, ahead of
 * the first request's render.
 *
 * A pool per instance over the Supabase pooler (docs/playbooks/services.md §3), on node-postgres:
 * a parameterised query is one round trip (unnamed Parse, Bind, Execute, Sync in one flight), where
 * postgres.js with prepared statements off took two (it describes first). A connection never
 * pipelines (the next query waits for ReadyForQuery), so the Supavisor wedge cannot happen, and
 * unnamed statements are safe when a transaction lands on another backend. A transaction checks
 * one connection out of the pool for its whole body (BEGIN, the work, COMMIT, savepoints for
 * nested ones) and hands it back after. On the transaction pooler (port 6543, the Next app) ten
 * connections run a page's parallel reads in one or two waves; the pooler queues anything past its
 * own pool size. On the session pooler (ops-runner) each connection holds a database backend, so it
 * keeps five. A stalled connect fails in seconds. Idle connections past the pool's minimum close
 * after 5 s (Vercel's Fluid guidance: `attachDatabasePool` keeps the instance awake for the idle
 * timeout after each release, so a long one would hold it). On the transaction pooler, in the
 * production deployment only, the pool keeps `KEEP_OPEN` connections open between visits (`min`), so a
 * visit after a pause does not reconnect (see `warmConnections`). The pool asks for no statement
 * limit: Supavisor's transaction mode drops startup parameters (a 15 s one read `2min` through 6543,
 * 2026-10-21). Each caller's role carries its own (`20261029180000_app_database_roles.sql`): the Next
 * app connects as `dlogos_web` (8 s), ops-runner as `dlogos_ops` (60 s).
 */
const TRANSACTION_POOLER_PORT = "6543";

/** The clock is `performance`'s (Cache Components rejects `Date.now()` in a prerender). */
export const now = () => performance.timeOrigin + performance.now();

/**
 * Connections the transaction pooler's pool keeps open between visits: all of them (= `max`), so a warm
 * server's whole first wave runs on open connections (a page's first wave fits what a warm server keeps
 * open, docs/playbooks/services.md §4; the engineer's decision of 2026-10-21, 7 before). Production
 * only: every Preview deployment shares the staging pooler (200 client connections), and each of their
 * live or suspended instances would hold these, so a few dozen previews filled it (2026-10-21:
 * `EMAXCONN` on warm-ups and first-wave reads at 7 each). A preview's idle connections close after 5 s,
 * so a visit after a pause reconnects there. Pooler math: docs/playbooks/services.md §3.
 */
export const KEEP_OPEN = 10;

/**
 * The pool's options for a URL: its size and, on the transaction pooler in the production deployment
 * (`VERCEL_ENV`) only, the connections kept open.
 */
export function poolOptions(url: string, deployment: string | undefined = process.env.VERCEL_ENV) {
  const transactionPooler = new URL(url).port === TRANSACTION_POOLER_PORT;
  const keepOpen = transactionPooler && deployment === "production";
  return {
    max: transactionPooler ? 10 : 5,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 5_000,
    ...(keepOpen ? { min: KEEP_OPEN } : {}),
  };
}

/**
 * `sslmode` keeps libpq's meaning (`require` encrypts without verifying), as postgres.js read it. A
 * URL without `sslmode` connects in plaintext (node-postgres's default; libpq's would try TLS first).
 */
function libpqUrl(url: string): string {
  return /[?&]sslmode=/.test(url) ? `${url}&uselibpqcompat=true` : url;
}

const COMMIT = /^\s*commit\s*;?\s*$/i;

/**
 * A COMMIT that Postgres answers ROLLBACK (a statement in the transaction failed and the work caught
 * it) throws, so the transaction fails instead of passing as a success that wrote nothing.
 */
function failSilentRollback(client: PoolClient): void {
  const query = client.query.bind(client) as (...args: unknown[]) => unknown;
  client.query = ((...args: unknown[]) => {
    const result = query(...args);
    const first = args[0] as string | { text?: string } | undefined;
    const text = typeof first === "string" ? first : first?.text;
    if (!text || !COMMIT.test(text) || !(result instanceof Promise)) return result;
    return result.then((answer: QueryResult) => {
      if (answer.command === "ROLLBACK") throw new Error("COMMIT rolled back: a statement in the transaction failed");
      return answer;
    });
  }) as typeof client.query;
}

/** The live pool over a Postgres URL (`connectLive` wraps it in Drizzle; tests point it at PGlite). */
export function createPool(url: string, options: { max?: number; min?: number } = {}): Pool {
  const pool = new Pool({ connectionString: libpqUrl(url), ...poolOptions(url), ...options });
  pool.on("connect", (client) => {
    failSilentRollback(client);
    // A connection that dies while checked out with no query running (between a transaction's
    // statements) errors on the client, where the pool listens only while it is idle: unhandled, that
    // would crash the process. The statement that next uses it rejects, and the pool discards it on release.
    client.on("error", (err) => console.warn("[db] connection lost:", err.message));
  });
  // An idle connection the pooler drops errors on the pool; unhandled, that would crash the process.
  // The pool discards that connection and opens a fresh one on the next query.
  pool.on("error", (err) => console.warn("[db] idle connection closed:", err.message));
  // On Vercel Fluid: the instance waits for idle connections to close before it suspends (a no-op elsewhere).
  attachDatabasePool(pool);
  return pool;
}

/** How long a pool whose warm-up failed is not warmed again (`warmConnections`). */
export const WARM_BACKOFF_MS = 30_000;
const warmFailedAt = new WeakMap<Pool, number>();

/**
 * A cold pool pays connection setup inside its first wave of reads: TCP and the pooler's SCRAM auth,
 * four round trips iad1 to us-west-1 (about 265 ms on a quiet instance; two more with TLS).
 * `warmConnections` opens the pool's connections in the
 * background before that wave: `instrumentation.ts` `register()` opens the live pool as an instance's
 * first request is prepared (`warmOnBoot`), and `getDb()` warms whenever the pool has emptied (its
 * idle connections close after 5 s), so the holes a request starts after its first read find open
 * connections. It opens every slot (`max`, the pool's size): a query that finds no idle connection
 * while the pool has room opens one of its own and waits for that one, so with fewer warm connections
 * than slots a wave that starts while they are still connecting gains nothing. Nothing awaits it and
 * it never throws; a failed connect is logged once and the next query connects as usual. After a
 * failed connect (a full pooler answers `EMAXCONN`) it does not warm that pool again for
 * `WARM_BACKOFF_MS`: `getDb()` warms an empty pool on every read, so without it each read would open
 * every slot against a pooler that refuses them. Reads still connect one each and degrade on failure,
 * as without warming. Warm connections are ordinary idle ones: in production the pool keeps
 * `KEEP_OPEN` of them between visits (all ten today) and closes any rest after 5 s, while `attachDatabasePool` still holds the request that released them
 * (`register()` runs in the first request's prepare). The kept ones stay open while the instance is
 * suspended; each holds a pooler client slot (docs/playbooks/services.md §3, "Keep connections open
 * between visits"). A pool with any connection open or opening is left alone.
 */
export function warmConnections(pool: unknown, count?: number): void {
  try {
    // `totalCount` counts the connections open and those still connecting.
    if (!(pool instanceof Pool) || pool.totalCount > 0) return;
    if (now() - (warmFailedAt.get(pool) ?? -Infinity) < WARM_BACKOFF_MS) return;
    const slots = Math.min(count ?? pool.options.max ?? 0, pool.options.max ?? 0);
    let logged = false;
    for (let i = 0; i < slots; i++) {
      pool.connect().then(
        (client) => client.release(),
        (err: Error) => {
          warmFailedAt.set(pool, now());
          if (!logged) console.warn("[db] warm-up connect failed:", err.message);
          logged = true;
        },
      );
    }
  } catch {
    // Warming is an optimisation: a request never fails on it.
  }
}

/**
 * Whether `getDb()` warms this URL's pool: the transaction pooler only (the Next app; ops-runner's
 * session pooler holds a database backend per connection and runs no page waves), never while a
 * deploy prerenders (no database work belongs to the build) and never under a test runner.
 */
export function warmsOnUse(url: string): boolean {
  if (process.env.NEXT_PHASE === "phase-production-build" || process.env.NODE_ENV === "test") return false;
  try {
    return new URL(url).port === TRANSACTION_POOLER_PORT;
  } catch {
    return false;
  }
}

/**
 * A kept connection unused this long is not trusted: the instance may have been suspended with it
 * open, and the pooler or a NAT on the way may have dropped it since. Past it, `getDb()` replaces the
 * pool (the old one closes in the background) and warms the new one, so a dropped socket never fails
 * a statement. On the Preview (2026-10-20) kept connections answered after 5 and 10 min idle; after
 * 20 min Vercel had replaced the instance (a cold start, a new pool).
 */
export const STALE_AFTER_MS = 15 * 60_000;

/**
 * The live pool, one per process on `globalThis`: Next compiles the instrumentation hook, the App
 * Router, Server Actions and the Pages API into separate module graphs, and a module-level variable
 * would give each its own pool (the warm one in `register()` unused by the pages). `db` is the
 * Drizzle client over `pool`, made by the first `getDb()` in each process (never by `register()`).
 */
export type LiveSlot<D = unknown> = { pool: Pool; db?: D; warm: boolean; usedAt: number };
const LIVE = Symbol.for("dlogos.db.live");
export const liveSlot = <D>() => globalThis as { [LIVE]?: LiveSlot<D> };

/** Opens the live pool for `url` into the process slot; `usedAt` follows every checkout and release. */
export function openLive<D>(url: string): LiveSlot<D> {
  const live: LiveSlot<D> = { pool: createPool(url), warm: warmsOnUse(url), usedAt: now() };
  const touch = () => {
    live.usedAt = now();
  };
  live.pool.on("acquire", touch);
  live.pool.on("release", touch);
  return live;
}

/**
 * The process's live pool: the slot's, replaced when unused past `STALE_AFTER_MS` (the old one closes
 * in the background), opened when missing, and warmed when it has emptied. Throws without
 * `DATABASE_URL_POOLER`.
 */
export function livePool<D>(): LiveSlot<D> {
  const g = liveSlot<D>();
  let live = g[LIVE];
  if (live?.warm && now() - live.usedAt > STALE_AFTER_MS) {
    live.pool.end().catch(() => undefined);
    live = undefined;
  }
  if (!live) {
    const url = process.env.DATABASE_URL_POOLER;
    if (!url) throw new Error("DATABASE_URL_POOLER is not set");
    live = g[LIVE] = openLive<D>(url);
  }
  live.usedAt = now();
  if (live.warm) warmConnections(live.pool);
  return live;
}

/**
 * `instrumentation.ts` `register()`: the instance starts connecting while its first request renders.
 * The live pooler only (`warmsOnUse`); demo mode never builds its PGlite database here, and a process
 * that runs the proxy (`markProxyProcess`) warms nothing. Never throws.
 */
export function warmOnBoot(): void {
  if (isDemoMode() || !process.env.DATABASE_URL_POOLER || (globalThis as { [PROXY_PROCESS]?: boolean })[PROXY_PROCESS]) return;
  try {
    livePool();
  } catch {
    // Warming is an optimisation: a request never fails on it.
  }
}

const PROXY_PROCESS = Symbol.for("dlogos.db.proxyProcess");

/**
 * `proxy.ts`, at module load: this process runs the proxy. On Vercel the proxy is its own function,
 * and Next calls `register()` there too (before each first request, after the proxy module loaded),
 * which would open the pages' whole pool (10, all kept in production) for a flag read every 30 s.
 * Under `next start` the pages and the proxy share one process; `register()` runs at server start,
 * before the proxy loads, so the pages still warm there.
 */
export function markProxyProcess(): void {
  (globalThis as { [PROXY_PROCESS]?: boolean })[PROXY_PROCESS] = true;
}
