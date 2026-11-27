import { is, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { PgTransaction, type PgDatabase, type PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { isDemoMode } from "@/mocks/demo/flags";
import { createPool, livePool, warmConnections } from "./pool";
import * as tables from "./schema";
import * as relations from "./relations";

export { KEEP_OPEN, markProxyProcess, poolOptions, STALE_AFTER_MS, WARM_BACKOFF_MS, warmOnBoot, warmsOnUse } from "./pool";

export const dbSchema = { ...tables, ...relations };

/** What every service takes: the live pooler connection, or PGlite in demo mode. */
export type Db = PgDatabase<PgQueryResultHKT, typeof dbSchema>;

/** The driver client behind a `Db`: the node-postgres `Pool` on the live client, PGlite in demo mode. */
const poolOf = (db: Db): unknown => (db as unknown as { $client: unknown }).$client;

/** Drizzle over a pool (the pool, its options and its warm-up: `db/pool.ts`). */
const wrap = (pool: Pool): Db => drizzle(pool, { schema: dbSchema }) as unknown as Db;

/** The live client over a Postgres URL (`getDb` holds one per instance; tests point it at PGlite). */
export function connectLive(url: string, options: { max?: number; min?: number } = {}): Db {
  return wrap(createPool(url, options));
}

/**
 * `work` inside a transaction that first holds a transaction-scoped advisory lock on `key` (a 63-bit
 * integer), so writers on the same key run one after another and each statement in `work` reads what
 * the previous holder committed (READ COMMITTED: a statement's snapshot starts with the statement, so
 * the lock must be its own statement before them; a lock taken inside one statement does not refresh
 * that statement's snapshot). On the live pool, BEGIN and the lock travel as one simple-query flight on
 * one checked-out client (the key is an integer literal, never text), then `work`, then COMMIT: one
 * round trip more than `work` plus the COMMIT. Inside a caller's transaction the lock joins it (held
 * until that commit). PGlite (demo, tests) runs one statement at a time, so a plain transaction does.
 */
export async function withAdvisoryLock<T>(db: Db, key: bigint, work: (tx: Db) => Promise<T>): Promise<T> {
  const literal = BigInt.asIntN(64, key).toString();
  if (!/^-?\d+$/.test(literal)) throw new Error("advisory lock key must be an integer");
  if (is(db, PgTransaction)) {
    await db.execute(sql.raw(`select pg_advisory_xact_lock(${literal})`));
    return work(db);
  }
  const client = poolOf(db);
  if (!(client instanceof Pool)) {
    return db.transaction(async (tx) => {
      await tx.execute(sql.raw(`select pg_advisory_xact_lock(${literal})`));
      return work(tx as unknown as Db);
    });
  }
  const conn = await client.connect();
  try {
    await conn.query(`begin; select pg_advisory_xact_lock(${literal})`);
    try {
      const result = await work(drizzle(conn, { schema: dbSchema }) as unknown as Db);
      await conn.query("commit");
      return result;
    } catch (error) {
      await conn.query("rollback").catch(() => undefined);
      throw error;
    }
  } finally {
    conn.release();
  }
}

/** Opens the pool's connections in the background (`db/pool.ts` `warmConnections`); PGlite is left alone. */
export function warmPool(db: Db, count?: number): void {
  warmConnections(poolOf(db), count);
}

/**
 * The live client: Drizzle over the process's pool (`db/pool.ts` `livePool`: one per process, replaced
 * when stale, warmed when emptied), made once per pool; PGlite in demo mode.
 */
export async function getDb(): Promise<Db> {
  if (isDemoMode()) return (await import("./demo")).getDemoDb();
  const live = livePool<Db>();
  return (live.db ??= wrap(live.pool));
}

const PROXY = Symbol.for("dlogos.db.proxy");

/**
 * The proxy's client (`proxy.ts`: the password flag, the profile and `/d/` alias lookups): one
 * connection, never warmed, none kept open (it closes after 5 s idle). Its reads are memoized per
 * instance and time out to the page after 1 s, so they queue on the one connection rather than hold
 * pooler slots. Demo mode: PGlite, as `getDb`.
 */
export async function getProxyDb(): Promise<Db> {
  if (isDemoMode()) return (await import("./demo")).getDemoDb();
  const g = globalThis as { [PROXY]?: Db };
  if (!g[PROXY]) {
    const url = process.env.DATABASE_URL_POOLER;
    if (!url) throw new Error("DATABASE_URL_POOLER is not set");
    g[PROXY] = connectLive(url, { max: 1, min: 0 });
  }
  return g[PROXY];
}
