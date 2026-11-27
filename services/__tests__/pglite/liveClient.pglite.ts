// The live client (`db/client.ts` `connectLive`: node-postgres with the pool's options) against
// real SQL over the wire: PGlite on a local port (`_wire.ts`). Its transactions are what every
// vote, pledge and claim writes through. Under postgres.js (before 2026-10-16) `begin` never
// claimed its connection with `max_pipeline: 0`, so every `db.transaction` threw on the live
// database while demo mode (PGlite's in-process driver) passed (the nominate flow's vote rolled
// back to "We couldn't record your vote").
// `npm run test:pglite`; each file runs in its own process.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool, PoolClient } from "pg";
import { connectLive, poolOptions, withAdvisoryLock, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { nominationSignatures as ns } from "@/db/schema";
import { resolvePair } from "@/services/nominations";
import { castPublicVote, type Pair } from "@/services/votes";
import { serveOverTcp } from "./_wire";

let live: Db;
let pair: Pair;
let stop: () => Promise<void>;
let dropAll: () => void;

before(async () => {
  const demo = await getDemoDb();
  const resolved = await resolvePair(demo, { podcastSlug: "acquired", nominee: "sam-altman-d3a002" });
  assert.ok(resolved, "the fixture pair resolves");
  pair = { podcastId: resolved.podcastId, nomineeProfileId: resolved.nomineeProfileId };
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  dropAll = served.dropAll;
  live = connectLive(served.url);
});

after(async () => {
  await poolOf(live).end();
  await stop();
});

const votesBy = async (email: string) => live.select({ id: ns.id }).from(ns).where(and(eq(ns.podcastId, pair.podcastId), eq(ns.nomineeProfileId, pair.nomineeProfileId), eq(ns.email, email)));
/** node-postgres answers `execute` with a result whose `rows` are the rows. */
const rowsOf = (result: unknown) => (result as { rows: Array<Record<string, unknown>> }).rows;
const poolOf = (db: Db) => (db as unknown as { $client: Pool }).$client;
const signer = (email: string) => ({ profileId: null, email, firstName: "Wire", lastName: "Test", displayName: "Wire T." });

test("a transaction commits over the live client", async () => {
  const one = await live.transaction(async (tx) => rowsOf(await tx.execute(sql`select 1 as one`))[0]);
  assert.deepEqual({ ...one }, { one: 1 });
});

test("the vote is written through the live client (castPublicVote, one transaction)", async () => {
  const vote = await castPublicVote(live, { pair, signer: signer("wire.vote@example.com"), comment: "Over the wire", ipHash: null, referrerCode: null });
  assert.equal(vote.isNew, true);
  assert.equal((await votesBy("wire.vote@example.com")).length, 1);
  const again = await castPublicVote(live, { pair, signer: signer("wire.vote@example.com"), comment: null, ipHash: null, referrerCode: null });
  assert.deepEqual({ id: again.id, isNew: again.isNew }, { id: vote.id, isNew: false });
});

test("a throw rolls the transaction back, and the connection is not left inside it", async () => {
  await assert.rejects(
    live.transaction(async (tx) => {
      await castPublicVote(tx as unknown as Db, { pair, signer: signer("wire.rollback@example.com"), comment: null, ipHash: null, referrerCode: null });
      throw new Error("abort");
    }),
    /abort/,
  );
  assert.equal((await votesBy("wire.rollback@example.com")).length, 0);
  const [state] = rowsOf(await live.execute(sql`select txid_current_if_assigned() as open`));
  assert.equal(state.open, null, "the next statement runs outside any transaction");
});

test("a failed statement the work caught still fails the transaction (no silent ROLLBACK as success)", async () => {
  await assert.rejects(
    live.transaction(async (tx) => {
      await castPublicVote(tx as unknown as Db, { pair, signer: signer("wire.aborted@example.com"), comment: null, ipHash: null, referrerCode: null });
      await tx.execute(sql`select 1 / 0`).catch(() => null);
    }),
    (error: { message?: string; cause?: { message?: string } }) => /COMMIT rolled back/.test(`${error.message} ${error.cause?.message ?? ""}`),
  );
  assert.equal((await votesBy("wire.aborted@example.com")).length, 0);
});

test("a nested transaction is a savepoint: its rollback keeps the outer write", async () => {
  await live.transaction(async (tx) => {
    await castPublicVote(tx as unknown as Db, { pair, signer: signer("wire.outer@example.com"), comment: null, ipHash: null, referrerCode: null });
    await assert.rejects(
      tx.transaction(async (inner) => {
        await castPublicVote(inner as unknown as Db, { pair, signer: signer("wire.inner@example.com"), comment: null, ipHash: null, referrerCode: null });
        throw new Error("inner abort");
      }),
      /inner abort/,
    );
  });
  assert.equal((await votesBy("wire.outer@example.com")).length, 1);
  assert.equal((await votesBy("wire.inner@example.com")).length, 0);
});

test("a transaction holds one connection for its whole body, and other reads never run on it", async () => {
  const pool = poolOf(live);
  const checkedOut: PoolClient[] = [];
  const connect = pool.connect.bind(pool) as () => Promise<PoolClient>;
  // Drizzle checks the transaction's client out with a bare `connect()`; `pool.query` passes a callback.
  pool.connect = ((...args: unknown[]) => {
    if (args.length) return (connect as (...a: unknown[]) => unknown)(...args);
    return connect().then((client) => (checkedOut.push(client), client));
  }) as typeof pool.connect;
  try {
    const ids = await live.transaction(async (tx) => {
      const first = rowsOf(await tx.execute(sql`select txid_current()::text as id`))[0].id;
      await castPublicVote(tx as unknown as Db, { pair, signer: signer("wire.held@example.com"), comment: null, ipHash: null, referrerCode: null });
      assert.equal(pool.totalCount - pool.idleCount, 1, "the body holds exactly one checked-out connection");
      const last = rowsOf(await tx.execute(sql`select txid_current()::text as id`))[0].id;
      return [first, last];
    });
    assert.equal(ids[0], ids[1], "every statement of the body ran in the same transaction");
    assert.equal(checkedOut.length, 1, "one connection for the whole transaction");
    assert.equal(pool.idleCount, pool.totalCount, "and it is back in the pool after");
    assert.equal((await votesBy("wire.held@example.com")).length, 1);
  } finally {
    pool.connect = connect as typeof pool.connect;
  }
});

// The pool asks for no statement limit: Supavisor's transaction mode drops startup parameters (a 15 s
// one read `2min` through 6543, 2026-10-21). Each caller's role carries its own
// (`20261029180000_app_database_roles.sql`, appRoles.pglite.ts).
test("the pool asks for no statement timeout: the caller's role carries it", () => {
  const app = poolOptions("postgres://u:p@aws-0-us-west-1.pooler.supabase.com:6543/postgres", "production");
  const preview = poolOptions("postgres://u:p@aws-0-us-west-1.pooler.supabase.com:6543/postgres", "preview");
  const ops = poolOptions("postgres://u:p@aws-0-us-west-1.pooler.supabase.com:5432/postgres", "production");
  assert.deepEqual(app, { max: 10, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 5_000, min: 10 });
  assert.deepEqual(preview, { max: 10, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 5_000 });
  assert.deepEqual(ops, { max: 5, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 5_000 });
  const options = poolOf(live).options as { statement_timeout?: number; idleTimeoutMillis?: number };
  assert.equal(options.statement_timeout, undefined);
  assert.equal(options.idleTimeoutMillis, 5_000);
});

// The vote is one statement without a transaction (`recordSignature`): its number is the pair's
// max + 1 and its invite code the first free candidate, both read inside that statement. Ten first
// votes from ten addresses at once over the pool: none fails, each is new with its own invite code.
// PGlite runs one statement at a time, so the numbers come out distinct here; on Postgres two
// concurrent first votes can still share a number (no constraint holds it, as with the transaction
// before; docs/routes/nomination.md "Voter #N is not the voter's position").
test("concurrent first votes on one pair over the pool: every vote lands, each with its own code", async () => {
  const emails = Array.from({ length: 10 }, (_, i) => `wire.burst${i}@example.com`);
  const votes = await Promise.all(emails.map((email) => castPublicVote(live, { pair, signer: signer(email), comment: null, ipHash: null, referrerCode: null })));
  assert.ok(votes.every((v) => v.isNew), "every vote is new");
  assert.equal(new Set(votes.map((v) => v.id)).size, 10);
  assert.equal(new Set(votes.map((v) => v.inviteCode)).size, 10, "distinct invite codes");
  assert.equal(new Set(votes.map((v) => v.signatureNumber)).size, 10, "distinct numbers (statements serialize on PGlite)");
  for (const email of emails) assert.equal((await votesBy(email)).length, 1);
});

// A connection that dies mid-transaction (the network, a pooler restart): the transaction rejects,
// nothing escapes as an uncaught error, and the pool discards the dead client, so the next query runs
// on a fresh connection. The same for the vote's first-vote path (BEGIN + the pair's lock on one client).
test("a connection dropped mid-transaction: the transaction rejects, nothing is uncaught, the next query works", async () => {
  const uncaught: unknown[] = [];
  const onUncaught = (error: unknown) => uncaught.push(error);
  process.on("uncaughtException", onUncaught);
  try {
    await assert.rejects(
      live.transaction(async (tx) => {
        await tx.execute(sql`select 1`);
        dropAll();
        await tx.execute(sql`select 2`);
      }),
    );
    await assert.rejects(
      withAdvisoryLock(live, BigInt(7), async (tx) => {
        dropAll();
        await tx.execute(sql`select 3`);
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    const [row] = rowsOf(await live.execute(sql`select 4 as four`));
    assert.equal(row.four, 4, "the pool answers on a fresh connection");
    const vote = await castPublicVote(live, { pair, signer: signer("wire.after-drop@example.com"), comment: null, ipHash: null, referrerCode: null });
    assert.equal(vote.isNew, true, "and a vote lands after it");
    assert.deepEqual(uncaught, [], "no uncaught error");
  } finally {
    process.off("uncaughtException", onUncaught);
  }
});
