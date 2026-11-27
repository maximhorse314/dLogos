// PARITY of the feed and favourites builders (2026-10-21): every refactored runner (`listActivity` over
// `activityQuery`, the one-statement site feed, the ticker split, the favourites lists in one statement
// each) returns the same bytes as its frozen oracle (`_oracle/activity.ts`, `_oracle/feeds.ts`,
// `_oracle/favoriteLists.ts`), and each builder read inside a bundle (`runBundle`: `jsonRows`, keyed by a
// slug the statement resolves) maps to the runner's answer: through both drivers (PGlite, and the live
// node-postgres client over the wire). `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { jsonRows, runBundle } from "@/db/bundle";
import { profiles } from "@/db/schema";
import {
  activityQuery,
  activityRowOrder,
  bucketTicker,
  fanActivityColumns,
  listActivity,
  listFanActivity,
  listNominationActivity,
  listSiteActivity,
  listSpeakerActivity,
  speakerActivityColumns,
  tickerLookup,
  toActivityRow,
  toFeedPage,
} from "@/services/discovery";
import {
  favoritePodcastsQuery,
  listFavoritePodcasts,
  listNominationFavorites,
  listSpeakerFavorites,
  nominationFavoritesQuery,
  speakerFavoritesQuery,
  toFavoritePodcast,
  toNominationFavorite,
  toSpeakerFavorite,
} from "@/services/favorites";
import * as oldFeeds from "./_oracle/feeds";
import * as oldFavorites from "./_oracle/favoriteLists";
import { serveOverTcp } from "./_wire";

type Row = Record<string, any>;

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let people: { id: string; slug: string }[] = [];
let pairs: { podcastId: string; nomineeProfileId: string; xHandle: string | null }[] = [];

const rows = async (db: Db, q: ReturnType<typeof sql>) => ((await db.execute(q)) as unknown as { rows: Row[] }).rows;
const slugRef = (slug: string) => sql`(select ${profiles.id} from ${profiles} where ${eq(profiles.slug, slug)})`;
/** JSON round trip: what a cached read hands the page (no `undefined` keys). */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  await seedFavorites(demo);
  people = (await rows(demo, sql`select id, slug from profiles where slug is not null order by slug`)) as { id: string; slug: string }[];
  pairs = (await rows(
    demo,
    sql`select distinct s.podcast_id, s.nominee_profile_id, n.x_handle from nomination_signatures s join profiles n on n.id = s.nominee_profile_id order by 1, 2`,
  )).map((r) => ({ podcastId: r.podcast_id, nomineeProfileId: r.nominee_profile_id, xHandle: r.x_handle }));
  assert.ok(people.length > 10 && pairs.length > 5, "the demo has people and pairs");
});

after(async () => {
  await (live as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  await stop();
});

/**
 * The demo has almost no favourites: this process's copy gets shows, speakers (by profile key, a legacy
 * row by handle only, a handle nobody has) and nominations for a few fans, two on the same instant (the
 * id breaks the tie).
 */
async function seedFavorites(db: Db) {
  const fans = await rows(db, sql`select id from profiles where slug is not null order by slug limit 3`);
  const shows = await rows(db, sql`select id from podcasts order by slug limit 5`);
  const speakers = await rows(db, sql`select id, x_handle from profiles where x_handle is not null and (profile_type = 'reserved' or node_type = 'kol') order by slug limit 3`);
  const signed = await rows(db, sql`select distinct podcast_id, nominee_profile_id from nomination_signatures order by 1, 2 limit 4`);
  for (const [i, fan] of Array.from(fans.entries())) {
    for (const [j, show] of Array.from(shows.entries())) {
      if ((i + j) % 2) continue;
      await db.execute(sql`insert into podcast_favorites (profile_id, podcast_id, created_at) values (${fan.id}, ${show.id}, ${j < 2 ? "2026-10-01 10:00:00.5+00" : sql`now() - ${`${j} hours`}::interval`}) on conflict do nothing`);
    }
    for (const [j, sp] of Array.from(speakers.entries())) {
      if (sp.id === fan.id) continue;
      await db.execute(sql`insert into speaker_favorites (profile_id, speaker_profile_id, x_handle, created_at) values (${fan.id}, ${j === 1 ? null : sp.id}, ${sp.x_handle}, now() - ${`${j} minutes`}::interval)`);
    }
    await db.execute(sql`insert into speaker_favorites (profile_id, speaker_profile_id, x_handle, comment) values (${fan.id}, null, '@nobody-has-this', 'gone')`);
    for (const [j, p] of Array.from(signed.entries())) {
      await db.execute(sql`insert into nomination_favorites (profile_id, podcast_id, nominee_profile_id, created_at) values (${fan.id}, ${p.podcast_id}, ${p.nominee_profile_id}, ${j < 2 ? "2026-10-02 09:00:00+00" : sql`now() - ${`${j} days`}::interval`}) on conflict do nothing`);
    }
  }
}

for (const [driver, dbOf] of [
  ["PGlite", () => demo],
  ["the live client", () => live],
] as const) {
  test(`${driver}: the favourites lists match their oracles, alone and inside a bundle keyed by slug`, async () => {
    const db = dbOf();
    let compared = 0;
    for (const p of people) {
      const [pods, spks, noms] = await Promise.all([
        listFavoritePodcasts(db, { profileId: p.id, limit: 24 }),
        listSpeakerFavorites(db, { profileId: p.id, limit: 24 }),
        listNominationFavorites(db, { profileId: p.id, limit: 50 }),
      ]);
      assert.deepStrictEqual(pods, await oldFavorites.listFavoritePodcasts(db, { profileId: p.id, limit: 24 }), `${p.slug}: podcasts`);
      assert.deepStrictEqual(spks, await oldFavorites.listSpeakerFavorites(db, { profileId: p.id, limit: 24 }), `${p.slug}: speakers`);
      assert.deepStrictEqual(noms, await oldFavorites.listNominationFavorites(db, { profileId: p.id, limit: 50 }), `${p.slug}: nominations`);
      const ref = slugRef(p.slug);
      const row = (await runBundle(db, {
        pods: jsonRows(favoritePodcastsQuery(db, { profileId: ref, limit: 24 }), sql`s.n`),
        spks: jsonRows(speakerFavoritesQuery(db, { profileId: ref, limit: 24 }), sql`s.n`),
        noms: jsonRows(nominationFavoritesQuery(db, { profileId: ref, limit: 2 }), sql`s.n`),
      })) as Row;
      assert.deepStrictEqual(plain(row.pods.map(toFavoritePodcast)), plain(pods), `${p.slug}: podcasts in a bundle`);
      assert.deepStrictEqual(plain(row.spks.map(toSpeakerFavorite)), plain(spks), `${p.slug}: speakers in a bundle`);
      assert.deepStrictEqual(plain(row.noms.map(toNominationFavorite)), plain(noms.slice(0, 2)), `${p.slug}: nominations in a bundle (limit 2: the tie)`);
      compared += pods.length + spks.length + noms.length;
    }
    assert.ok(compared > 20, `compared real rows (${compared})`);
  });

  test(`${driver}: the fan's and the speaker's feeds match their oracles, alone and inside a bundle keyed by slug`, async () => {
    const db = dbOf();
    let compared = 0;
    for (const p of people) {
      for (const page of [1, 2]) {
        const fan = await listFanActivity(db, { profileId: p.id, page, perPage: 3 });
        const speaker = await listSpeakerActivity(db, { profileId: p.id, page, perPage: 3 });
        assert.deepStrictEqual(fan, await oldFeeds.listFanActivity(db, { profileId: p.id, page, perPage: 3 }), `${p.slug}: fan page ${page}`);
        assert.deepStrictEqual(speaker, await oldFeeds.listSpeakerActivity(db, { profileId: p.id, page, perPage: 3 }), `${p.slug}: speaker page ${page}`);
        const row = (await runBundle(db, {
          ...fanActivityColumns(db, "fan", { profileId: slugRef(p.slug), page, perPage: 3 }),
          ...speakerActivityColumns(db, "speaker", { profileId: slugRef(p.slug), page, perPage: 3 }),
        })) as Row;
        assert.deepStrictEqual(toFeedPage(row, "fan", { page, perPage: 3 }), fan, `${p.slug}: fan page ${page} in a bundle`);
        assert.deepStrictEqual(toFeedPage(row, "speaker", { page, perPage: 3 }), speaker, `${p.slug}: speaker page ${page} in a bundle`);
        compared += fan.rows.length + speaker.rows.length;
      }
    }
    assert.ok(compared > 20, `compared real rows (${compared})`);
  });

  test(`${driver}: the site feed (one statement) and the tickers match their oracles`, async () => {
    const db = dbOf();
    for (const q of [{ limit: 5 }, { limit: 50, sinceDays: 3650 }, { limit: 7, types: ["vote"] as const }]) {
      const page = await listSiteActivity(db, q);
      assert.deepStrictEqual(page, await oldFeeds.listSiteActivity(db, q), `site feed ${JSON.stringify(q)}`);
      if (page.nextCursor) {
        const next = { ...q, cursor: page.nextCursor };
        assert.deepStrictEqual(await listSiteActivity(db, next), await oldFeeds.listSiteActivity(db, next), "site feed, next page");
      }
    }
    // Requests by profile id and by handle alone (the handle resolved first), one pair under both forms.
    const requests = pairs.slice(0, 6).flatMap((p, i) => [
      { podcastId: p.podcastId, nomineeProfileId: i % 2 ? p.nomineeProfileId : null, xHandle: p.xHandle },
      ...(i === 0 && p.xHandle ? [{ podcastId: p.podcastId, nomineeProfileId: null, xHandle: p.xHandle }] : []),
    ]);
    for (const perNomination of [1, 4]) {
      const now = await listNominationActivity(db, { requests: requests as never, perNomination });
      assert.deepStrictEqual(now, await oldFeeds.listNominationActivity(db, { requests: requests as never, perNomination }), `tickers, ${perNomination} per pair`);
      assert.ok(Array.from(now.values()).some((lines) => lines.length > 0), "tickers with lines");
    }
    assert.deepStrictEqual(await listNominationActivity(db, { requests: [] }), await oldFeeds.listNominationActivity(db, { requests: [] }), "no requests");
  });

  test(`${driver}: activityQuery takes sets the statement selects, a computed limit, and an exact page`, async () => {
    const db = dbOf();
    const ids = pairs.slice(0, 4);
    const podcastIds = Array.from(new Set(ids.map((p) => p.podcastId)));
    const nomineeIds = Array.from(new Set(ids.map((p) => p.nomineeProfileId)));
    const inHand = await listActivity(db, { filter: { podcastId: podcastIds, nomineeProfileId: nomineeIds }, types: ["vote", "topic", "question"], limit: 9, exact: true });
    const inSet = sql`select ${profiles.id} from ${profiles} where ${profiles.id} in (${sql.join(
      nomineeIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    )})`;
    const built = activityQuery(db, {
      filter: { podcastId: podcastIds, nomineeProfileId: { in: inSet } },
      types: ["vote", "topic", "question"],
      limit: sql`greatest(4, (select 9))`,
      exact: true,
      withCount: true,
    });
    assert.ok(built);
    const row = (await runBundle(db, { rows: jsonRows(built.rows, activityRowOrder), total: built.total.as("total") })) as Row;
    assert.deepStrictEqual((row.rows as unknown[]).map(toActivityRow), inHand.rows, "a set and a computed limit read the same page");
    assert.equal(inHand.nextCursor, null, "an exact page has no cursor");
    assert.equal(inHand.rows.length, 9);
    const counted = await listActivity(db, { filter: { podcastId: podcastIds, nomineeProfileId: nomineeIds }, types: ["vote", "topic", "question"], limit: 9, withCount: true });
    assert.equal(Number(row.total), counted.total, "the total column");
    // The pure ticker pieces: no rows still give every key a bucket.
    assert.deepStrictEqual(Array.from(bucketTicker([], ["a", "b"], tickerLookup([], new Map()), 4).entries()), [["a", []], ["b", []]]);
  });
}
