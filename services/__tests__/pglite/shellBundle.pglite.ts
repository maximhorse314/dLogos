// The site-wide discovery builders and their one-statement bundle (`getDiscoveryBundle`, the app shell's
// reads) return the bytes the reads before them returned (`_oracle/shellReads.ts`, frozen 2026-10-21),
// through demo mode's PGlite driver and through the live client (node-postgres over the wire), so both
// drivers' value parsing is pinned. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import {
  getDiscoveryBundle,
  getTopShowNewestEpisode,
  listFeaturedNominations,
  rankNominations,
  rankPodcasts,
  rankSpeakers,
  type RankNominationsQuery,
  type RankPodcastsQuery,
  type RankSpeakersQuery,
} from "@/services/discovery";
import * as old from "./_oracle/shellReads";
import { serveOverTcp, type ServedPglite } from "./_wire";

let demo: Db;
let live: Db;
let served: ServedPglite;
let nominationQueries: Record<string, RankNominationsQuery> = {};

const PODCAST_QUERIES: Record<string, RankPodcastsQuery> = {
  votes1: { sort: "votes", limit: 1 },
  votes: { sort: "votes", limit: 50 },
  window: { sort: "window", windowDays: 30, limit: 24 },
  window7: { sort: "window", windowDays: 7, limit: 5 },
  nominations: { sort: "nominations", limit: 10 },
};
const SPEAKER_QUERIES: Record<string, RankSpeakersQuery> = {
  votes: { sort: "votes", limit: 5 },
  week: { sort: "week", limit: 12 },
  month: { sort: "month", limit: 24 },
  followers: { sort: "followers", limit: 30 },
  kol: { sort: "votes", isKol: true, limit: 30 },
};

before(async () => {
  demo = await getDemoDb();
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  live = connectLive(served.url);
  // The demo has no pins and few recent signatures: give this process's copy some, a hidden pair's pin
  // included (left out of the strip), so every part is compared on real rows.
  const pairs = ((await demo.execute(sql`
    select s.podcast_id, s.nominee_profile_id, n.x_handle, count(*)::int as votes
    from nomination_signatures s join profiles n on n.id = s.nominee_profile_id
    where n.x_handle is not null group by 1, 2, 3 order by 4 desc, 1, 2 limit 4`)) as unknown as { rows: Record<string, string>[] }).rows;
  assert.ok(pairs.length >= 3, "the demo has pairs with handles");
  for (let i = 0; i < pairs.length; i++) {
    await demo.execute(sql`insert into explore_featured_nominations (position, podcast_id, x_handle) values (${i + 1}, ${pairs[i].podcast_id}, ${pairs[i].x_handle})`);
  }
  await demo.execute(sql`update nomination_signatures set created_at = now() - interval '3 days' where id in (select id from nomination_signatures order by id limit 25)`);
  nominationQueries = {
    votes5: { sort: "votes", limit: 5 },
    votes: { sort: "votes", limit: 100 },
    newest: { sort: "newest", limit: 20 },
    latest: { sort: "latest", limit: 20 },
    hot: { sort: "hot", recentDays: 7, limit: 30, maxPerPodcast: 2 },
    week: { windowDays: 7, limit: 10 },
    show: { podcastId: pairs[0].podcast_id, limit: 8 },
    person: { nomineeProfileId: pairs[1].nominee_profile_id, limit: 8 },
    exclude: { limit: 10, exclude: [{ podcastId: pairs[0].podcast_id, nomineeProfileId: pairs[0].nominee_profile_id }] },
  };
});

after(async () => {
  await (live as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  await served.close();
});

const drivers = () => [
  ["demo (PGlite)", demo],
  ["live (node-postgres)", live],
] as const;

test("each builder's runner returns what the read before it returned, through both drivers", async () => {
  for (const [driver, db] of drivers()) {
    for (const [name, q] of Object.entries(nominationQueries)) assert.deepEqual(await rankNominations(db, q), await old.rankNominations(db, q), `${driver}: nominations ${name}`);
    for (const [name, q] of Object.entries(PODCAST_QUERIES)) {
      assert.deepEqual(await rankPodcasts(db, q), await old.rankPodcasts(db, q), `${driver}: podcasts ${name}`);
      assert.deepEqual(await getTopShowNewestEpisode(db, q), await old.getTopShowNewestEpisode(db, q), `${driver}: top show episode ${name}`);
    }
    for (const [name, q] of Object.entries(SPEAKER_QUERIES)) assert.deepEqual(await rankSpeakers(db, q), await old.rankSpeakers(db, q), `${driver}: speakers ${name}`);
    const featured = await listFeaturedNominations(db);
    assert.ok(featured.length >= 3, "the strip has rows to compare");
    assert.deepEqual(featured, await old.listFeaturedNominations(db), `${driver}: featured`);
  }
});

test("the bundle's parts equal the reads before them, in one statement, through both drivers", async () => {
  for (const [driver, db] of drivers()) {
    const episodeQuery = PODCAST_QUERIES.votes;
    const bundle = await getDiscoveryBundle(db, { nominations: nominationQueries, podcasts: PODCAST_QUERIES, speakers: SPEAKER_QUERIES, featured: true, topShowEpisode: episodeQuery });
    for (const [name, q] of Object.entries(nominationQueries)) assert.deepEqual(bundle.nominations[name], await old.rankNominations(db, q), `${driver}: nominations ${name}`);
    for (const [name, q] of Object.entries(PODCAST_QUERIES)) assert.deepEqual(bundle.podcasts[name], await old.rankPodcasts(db, q), `${driver}: podcasts ${name}`);
    for (const [name, q] of Object.entries(SPEAKER_QUERIES)) assert.deepEqual(bundle.speakers[name], await old.rankSpeakers(db, q), `${driver}: speakers ${name}`);
    assert.deepEqual(bundle.featured, await old.listFeaturedNominations(db), `${driver}: featured`);
    assert.deepEqual(bundle.topShowEpisode, await old.getTopShowNewestEpisode(db, episodeQuery), `${driver}: top show episode`);
    if (db === live) {
      const { statements } = await served.record(() => getDiscoveryBundle(db, { nominations: nominationQueries, podcasts: PODCAST_QUERIES, speakers: SPEAKER_QUERIES, featured: true, topShowEpisode: episodeQuery }));
      assert.equal(statements.length, 1, "one statement");
    }
    // Parts left out are empty, not read.
    const none = await getDiscoveryBundle(db, { speakers: { a: SPEAKER_QUERIES.votes } });
    assert.deepEqual(none.featured, []);
    assert.equal(none.topShowEpisode, null);
    assert.deepEqual(Object.keys(none.speakers), ["a"]);
  }
});
