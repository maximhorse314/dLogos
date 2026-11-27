// The grids' money rows (pledge totals per nomination, paid boost rows) through their builders return
// what the reads before them returned (`_oracle/gridTotals.ts`, frozen 2026-10-21) for every demo show
// and nominee, through both drivers (demo PGlite and the live client over the wire); and the same rows
// when the show is named by a slug lookup (`IdRef`) or the nominations by a pairs subquery.
// `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { podcasts } from "@/db/schema";
import { listNominationPledgeTotals } from "@/services/pledges";
import { listPaidBoostRows } from "@/services/boosts";
import { listNominationPledgeTotals as oldPledgeTotals, listPaidBoostRows as oldBoostRows } from "./_oracle/gridTotals";
import { serveOverTcp } from "./_wire";

type Row = Record<string, string>;
let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let shows: Row[] = [];
let nominees: string[] = [];

/** Order-free comparison: the reads group or filter without an order. */
const sorted = (rows: unknown[]) => rows.map((r) => JSON.stringify(r)).sort();

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  shows = ((await demo.execute(sql`select id, slug from podcasts where slug is not null order by 1`)) as unknown as { rows: Row[] }).rows;
  nominees = ((await demo.execute(sql`select distinct nominee_profile_id as id from nomination_signatures order by 1`)) as unknown as { rows: Row[] }).rows.map((r) => r.id);
  // Money on two shows' nominations, if the demo has none: paid and unpaid boosts.
  const [boosts] = ((await demo.execute(sql`select count(*)::int as n from nomination_boosts where status = 'paid'`)) as unknown as { rows: { n: number }[] }).rows;
  if (boosts.n === 0) {
    await demo.execute(sql`insert into nomination_boosts (podcast_id, nominee_profile_id, profile_id, amount_cents, status)
      select podcast_id, nominee_profile_id, signer_id, 300 + (row_number() over ())::int, case when row_number() over () % 4 = 0 then 'pending' else 'paid' end
      from (select distinct on (podcast_id, nominee_profile_id) podcast_id, nominee_profile_id, signer_id from nomination_signatures where signer_id is not null order by podcast_id, nominee_profile_id, created_at limit 12) s`);
  }
  const [pledges] = ((await demo.execute(sql`select count(*)::int as n from podcast_pledges`)) as unknown as { rows: { n: number }[] }).rows;
  console.info(`[grid totals] ${shows.length} shows, ${nominees.length} nominees, ${pledges.n} pledges`);
});

after(async () => {
  await (live as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  await stop();
});

const slugRef = (slug: string) => sql`(select ${podcasts.id} from ${podcasts} where ${podcasts.slug} = ${slug})`;

test("pledge totals: every show and nominee, both drivers, as before; by slug and by pairs the same rows", async () => {
  let rows = 0;
  for (const db of [demo, live]) {
    for (const show of shows) {
      const before = await oldPledgeTotals(db, { podcastIds: [show.id] });
      rows += before.length;
      assert.deepEqual(await listNominationPledgeTotals(db, { podcastIds: [show.id] }), before, `show ${show.slug}`);
      assert.deepEqual(sorted(await listNominationPledgeTotals(db, { podcastIds: [slugRef(show.slug)] })), sorted(before), `show ${show.slug} by slug`);
      const pairs = sql`select podcast_id, nominee_profile_id from nomination_signatures where podcast_id = ${show.id}`;
      assert.deepEqual(sorted(await listNominationPledgeTotals(db, { pairs })), sorted(await oldPairs(db, show.id)), `show ${show.slug} by pairs`);
    }
    for (const id of nominees) assert.deepEqual(await listNominationPledgeTotals(db, { nomineeProfileIds: [id] }), await oldPledgeTotals(db, { nomineeProfileIds: [id] }), `nominee ${id}`);
    assert.deepEqual(await listNominationPledgeTotals(db, { podcastIds: shows.map((s) => s.id) }), await oldPledgeTotals(db, { podcastIds: shows.map((s) => s.id) }), "every show at once");
    assert.deepEqual(await listNominationPledgeTotals(db, {}), [], "no scope, no rows");
  }
  console.info(`[grid totals] compared ${rows} pledge total rows`);
});

/** The frozen read's rows for a show's signed pairs (what a pairs subquery of its signatures covers). */
async function oldPairs(db: Db, podcastId: string) {
  const signed = new Set(
    ((await db.execute(sql`select distinct nominee_profile_id as id from nomination_signatures where podcast_id = ${podcastId}`)) as unknown as { rows: Row[] }).rows.map((r) => r.id),
  );
  return (await oldPledgeTotals(db, { podcastIds: [podcastId] })).filter((r) => r.nominee_profile_id !== null && signed.has(r.nominee_profile_id));
}

test("paid boost rows: every show and nominee, both drivers, as before; by slug and by pairs the same rows", async () => {
  let rows = 0;
  for (const db of [demo, live]) {
    for (const show of shows) {
      const before = await oldBoostRows(db, { podcastIds: [show.id] });
      rows += before.length;
      assert.deepEqual(sorted(await listPaidBoostRows(db, { podcastIds: [show.id] })), sorted(before), `show ${show.slug}`);
      assert.deepEqual(sorted(await listPaidBoostRows(db, { podcastIds: [slugRef(show.slug)] })), sorted(before), `show ${show.slug} by slug`);
      const pairs = sql`select podcast_id, nominee_profile_id from nomination_signatures where podcast_id = ${show.id}`;
      const signed = new Set(
        ((await db.execute(sql`select distinct nominee_profile_id as id from nomination_signatures where podcast_id = ${show.id}`)) as unknown as { rows: Row[] }).rows.map((r) => r.id),
      );
      assert.deepEqual(sorted(await listPaidBoostRows(db, { pairs })), sorted(before.filter((r) => r.nominee_profile_id !== null && signed.has(r.nominee_profile_id))), `show ${show.slug} by pairs`);
    }
    for (const id of nominees) assert.deepEqual(sorted(await listPaidBoostRows(db, { nomineeProfileIds: [id] })), sorted(await oldBoostRows(db, { nomineeProfileIds: [id] })), `nominee ${id}`);
    assert.deepEqual(await listPaidBoostRows(db, {}), [], "no scope, no rows");
  }
  assert.ok(rows > 0, "the comparison saw paid boosts");
  console.info(`[grid totals] compared ${rows} boost rows`);
});
