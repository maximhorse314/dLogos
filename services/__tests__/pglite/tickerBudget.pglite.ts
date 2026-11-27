// PER-CARD TICKERS (2026-10-22): a card's ticker reads that card's own newest rows (`tickerQuery`, a lateral
// per pair), so one busy card can no longer spend the budget the whole page shared (`max(120, keys × 24)`
// rows across every requested show × nominee). A quiet card next to a busy one still shows its line, through
// the runner (`listNominationActivity`) and inside a bundle (`tickerColumn`), on both drivers; the frozen
// runner (`_oracle/feeds.ts`) shows nothing for it. Untruncated pages answer as before: feedBuilders.pglite.ts.
// `npm run test:pglite`. Each file runs in its own process, so rows inserted here reach no other file.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { runBundle } from "@/db/bundle";
import { nominationSignatures } from "@/db/schema";
import { listNominationActivity, pairValues, tickerRowsPerKind } from "@/services/discovery";
import { tickerColumn, toTickers } from "@/services/dashboard/parts";
import { IDS } from "@/mocks/demo/fixtures/ids";
import * as oldFeeds from "./_oracle/feeds";
import { serveOverTcp } from "./_wire";

let demo: Db;
let live: Db;
let stop: () => Promise<void>;

const BUSY = { podcastId: IDS.podcastJre, nomineeProfileId: IDS.profCarmack };
const QUIET = { podcastId: IDS.podcastAllIn, nomineeProfileId: IDS.profPeterson };
const requests = [BUSY, QUIET];
const key = (p: { podcastId: string; nomineeProfileId: string }) => `${p.podcastId}:${p.nomineeProfileId}`;

before(async () => {
  demo = await getDemoDb();
  // The busy card: 130 public votes in the last minutes, newer than anything else on these shows.
  const busy = Array.from({ length: 130 }, (_, i) => ({
    ...BUSY,
    xHandle: "@id_aa_carmack",
    firstName: `Busy${i}`,
    lastName: "Fan",
    email: `busy${i}@example.com`,
    isPublic: true,
    inviteCode: `tb${i}`,
    createdAt: sql`now() - make_interval(secs => ${i + 1})`,
  }));
  await demo.insert(nominationSignatures).values(busy);
  // The quiet card: one public vote ten days ago.
  await demo.insert(nominationSignatures).values({
    ...QUIET,
    xHandle: "@jordanbpeterson",
    firstName: "Quiet",
    lastName: "Fan",
    email: "quiet.ticker@example.com",
    isPublic: true,
    inviteCode: "tbquiet",
    createdAt: sql`now() - make_interval(days => 10)`,
  });
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  live = connectLive(served.url);
  stop = () => served.close();
});

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

test("before: the shared budget starved the quiet card (the frozen runner)", async () => {
  const old = await oldFeeds.listNominationActivity(demo, { requests });
  assert.equal(old.get(key(BUSY))?.length, 4, "the busy card filled its ticker");
  assert.deepEqual(old.get(key(QUIET)), [], "the busy card's rows used the whole budget");
});

for (const driver of ["pglite", "node-postgres"] as const) {
  test(`${driver}: each card reads its own newest rows, the runner and the bundle alike`, async () => {
    const db = driver === "pglite" ? demo : live;
    const now = await listNominationActivity(db, { requests });
    const busy = now.get(key(BUSY)) ?? [];
    assert.equal(busy.length, 4, "the busy card keeps four lines");
    // Round-robin across kinds (the card's topics and questions too), each kind newest first.
    const votes = busy.filter((l) => l.kind === "vote").map((l) => l.actorName);
    assert.deepEqual(votes, ["Busy0 Fan", "Busy1 Fan", "Busy2 Fan", "Busy3 Fan"].slice(0, votes.length), "its newest votes");
    const quiet = now.get(key(QUIET)) ?? [];
    assert.ok(quiet.some((l) => l.actorName === "Quiet Fan"), "the quiet card shows its own vote");

    const row = await runBundle(db, { tickers: tickerColumn(db, "tickers", pairValues(requests)) });
    assert.deepEqual(toTickers(row.tickers as unknown[], requests), Object.fromEntries(now), "the bundle's column answers what the runner does");
  });
}

test("a card reads at most its lines plus two of each kind", async () => {
  assert.equal(tickerRowsPerKind(4), 6);
  assert.equal(tickerRowsPerKind(0), 3);
  const row = await runBundle(demo, { tickers: tickerColumn(demo, "tickers", pairValues([BUSY])) });
  const raws = row.tickers as { kind: string }[];
  assert.equal(raws.filter((r) => r.kind === "vote").length, tickerRowsPerKind(4), "six of the busy card's 130 votes are read");
});
