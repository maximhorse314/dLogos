// The nomination lists (a show's board, a person's shows) and a board's newest faces through their
// builders (`nominationListColumns`, `newestSignaturesQuery`: one statement each) return what the reads
// before them returned (`_oracle/listCore.ts`, frozen 2026-10-21): every demo show, person and pair,
// each sort and option, through both drivers (demo PGlite and the live client over the wire); a show
// named by its slug's lookup (`IdRef`) the same as by id. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { runBundle } from "@/db/bundle";
import { podcasts } from "@/db/schema";
import { listPodcastNominations, listSpeakerNominations, nominationListColumns, toNominationList, type NominationList, type NominationListQuery } from "@/services/nominations";
import { listNewestSignatures } from "@/services/votes";
import { listNewestSignatures as oldNewest, listPodcastNominations as oldPodcast, listSpeakerNominations as oldSpeaker } from "./_oracle/listCore";
import { serveOverTcp } from "./_wire";

type Row = Record<string, string>;
let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let shows: Row[] = [];
let people: string[] = [];
let pairs: { podcastId: string; nomineeProfileId: string }[] = [];

const QUERIES: NominationListQuery[] = [
  {},
  { limit: 12 },
  { limit: 1 },
  { sort: "recent", recentDays: 7, limit: 100 },
  { sort: "newest", limit: 5 },
  { sort: "latest", limit: 50, include: { signatures: 3 } },
  { limit: 50, include: { signatures: 6 } },
];

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  // A private signature with a name and one with no date, so the faces' redaction and order are compared.
  await demo.execute(sql`update nomination_signatures set is_public = false where id = (select id from nomination_signatures where signer_id is not null order by created_at desc limit 1)`);
  await demo.execute(sql`update nomination_signatures set created_at = null where id = (select id from nomination_signatures order by created_at limit 1)`);
  shows = ((await demo.execute(sql`select id, slug from podcasts where slug is not null order by 1`)) as unknown as { rows: Row[] }).rows;
  people = ((await demo.execute(sql`select distinct nominee_profile_id as id from nomination_signatures order by 1`)) as unknown as { rows: Row[] }).rows.map((r) => r.id);
  pairs = ((await demo.execute(sql`select distinct podcast_id, nominee_profile_id from nomination_signatures order by 1, 2`)) as unknown as { rows: Row[] }).rows.map((r) => ({
    podcastId: r.podcast_id,
    nomineeProfileId: r.nominee_profile_id,
  }));
  assert.ok(shows.length > 2 && people.length > 2 && pairs.length > 2, "the demo has lists to compare");
});

after(async () => {
  await (live as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  await stop();
});

/** A list without P5's `appearance`: the frozen oracle cannot know it once the demo has one (nominationLists.pglite.ts tests it). */
const asBefore = (list: NominationList): unknown => ({ ...list, rows: list.rows.map(({ appearance: _appearance, ...row }) => row) });

test("a show's nominations: every show and query, both drivers, as before; by slug the same", async () => {
  for (const db of [demo, live]) {
    for (const show of shows) {
      for (const query of QUERIES) {
        const before = asBefore(await oldPodcast(db, { podcastId: show.id, ...query }));
        assert.deepEqual(asBefore(await listPodcastNominations(db, { podcastId: show.id, ...query })), before, `${show.slug} ${JSON.stringify(query)}`);
        const bySlug = sql`(select ${podcasts.id} from ${podcasts} where ${podcasts.slug} = ${show.slug})`;
        assert.deepEqual(asBefore(toNominationList(await runBundle(db, nominationListColumns(db, { podcastId: bySlug }, query)))), before, `${show.slug} by slug ${JSON.stringify(query)}`);
      }
    }
    for (const pair of pairs.slice(0, 8)) {
      assert.deepEqual(asBefore(await listPodcastNominations(db, { ...pair, limit: 1, include: { signatures: 6 } })), asBefore(await oldPodcast(db, { ...pair, limit: 1, include: { signatures: 6 } })), `pair ${JSON.stringify(pair)}`);
    }
  }
});

test("a person's nominations: every person and query, both drivers, as before", async () => {
  for (const db of [demo, live]) {
    for (const id of people) {
      for (const query of QUERIES) assert.deepEqual(asBefore(await listSpeakerNominations(db, { nomineeProfileId: id, ...query })), asBefore(await oldSpeaker(db, { nomineeProfileId: id, ...query })), `${id} ${JSON.stringify(query)}`);
    }
  }
});

test("a board's newest faces: every pair, public only or all, both drivers, as before", async () => {
  for (const db of [demo, live]) {
    for (const perPair of [1, 4, 12]) {
      for (const filter of [undefined, { publicOnly: true }]) {
        assert.deepEqual(await listNewestSignatures(db, { pairs, perPair, filter }), await oldNewest(db, { pairs, perPair, filter }), `${perPair} ${JSON.stringify(filter)}`);
      }
    }
    assert.deepEqual(await listNewestSignatures(db, { pairs: [...pairs, pairs[0]], perPair: 4 }), await oldNewest(db, { pairs: [...pairs, pairs[0]], perPair: 4 }), "a pair asked twice");
    assert.deepEqual(await listNewestSignatures(db, { pairs: [], perPair: 4 }), {}, "no pairs");
  }
});
