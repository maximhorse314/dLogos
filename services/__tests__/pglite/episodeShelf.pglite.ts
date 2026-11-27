// PARITY of a profile's saved episodes and episode shelf builders (2026-10-21): `listFavoriteEpisodes` /
// `listWatchlist` over `savedEpisodesQuery`, and `getProfileEpisodeActivity` over `profileRatingsQuery` /
// `profileCommentsQuery`, return the same bytes as their frozen oracle (`_oracle/episodeShelf.ts`), and
// each builder read inside a bundle (`jsonRows`, keyed by a slug the statement resolves, a computed
// limit) maps to the runner's answer: through both drivers. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { jsonRows, runBundle } from "@/db/bundle";
import { profiles } from "@/db/schema";
import {
  getProfileEpisodeActivity,
  listFavoriteEpisodes,
  listWatchlist,
  profileCommentsQuery,
  profileRatingsQuery,
  savedEpisodesQuery,
  toProfileEpisodeComment,
  toProfileEpisodeRating,
  toWatchlistItem,
} from "@/services/episodes";
import * as old from "./_oracle/episodeShelf";
import { serveOverTcp } from "./_wire";

type Row = Record<string, any>;

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let people: { id: string; slug: string }[] = [];

const rows = async (db: Db, q: ReturnType<typeof sql>) => ((await db.execute(q)) as unknown as { rows: Row[] }).rows;
const slugRef = (slug: string) => sql`(select ${profiles.id} from ${profiles} where ${eq(profiles.slug, slug)})`;

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  // Saves, ratings and comments for a few profiles, on distinct instants (the oracle's order breaks no tie).
  const fans = await rows(demo, sql`select id, slug from profiles where slug is not null order by slug limit 3`);
  // The demo has no episodes: eight on two shows, one with an image.
  const shows = await rows(demo, sql`select id from podcasts order by slug limit 2`);
  for (let i = 0; i < 8; i++) {
    await demo.execute(sql`insert into episodes (podcast_id, guid, slug, title, image_url) values (${shows[i % 2].id}, ${`shelf-${i}`}, ${`shelf-episode-${i}`}, ${`Episode ${i}`}, ${i % 3 ? null : `https://img.test/e${i}.png`})`);
  }
  const eps = await rows(demo, sql`select id from episodes where guid like 'shelf-%' order by guid`);
  let minute = 0;
  for (const fan of fans) {
    for (const [i, ep] of Array.from(eps.entries())) {
      const at = sql`now() - ${`${++minute} minutes`}::interval`;
      await demo.execute(sql`insert into episode_saves (profile_id, episode_id, kind, created_at) values (${fan.id}, ${ep.id}, ${i % 3 ? "favorite" : "watchlist"}, ${at}) on conflict do nothing`);
      if (i % 2) await demo.execute(sql`insert into episode_ratings (profile_id, episode_id, stars, review, created_at) values (${fan.id}, ${ep.id}, ${String(0.5 + (i % 10) / 2)}, ${i % 4 ? "Good" : null}, ${at}) on conflict do nothing`);
      if (i % 3 !== 1) await demo.execute(sql`insert into episode_comments (profile_id, episode_id, content, timestamp_ms, created_at) values (${fan.id}, ${ep.id}, ${`note ${i}`}, ${i % 2 ? i * 1000 : null}, ${at})`);
    }
  }
  people = (await rows(demo, sql`select id, slug from profiles where slug is not null order by slug`)) as { id: string; slug: string }[];
});

after(async () => {
  await (live as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  await stop();
});

for (const [driver, dbOf] of [
  ["PGlite", () => demo],
  ["the live client", () => live],
] as const) {
  test(`${driver}: saved episodes and the episode shelf match their oracle, alone and inside a bundle keyed by slug`, async () => {
    const db = dbOf();
    let compared = 0;
    for (const p of people) {
      for (const limit of [3, 12]) {
        const favorites = await listFavoriteEpisodes(db, { profileId: p.id, limit });
        assert.deepStrictEqual(favorites, await old.listSavedEpisodes(db, { profileId: p.id, kind: "favorite", limit }), `${p.slug}: favourites (${limit})`);
        const shelf = await getProfileEpisodeActivity(db, { profileId: p.id, limit });
        assert.deepStrictEqual(shelf, await old.getProfileEpisodeActivity(db, { profileId: p.id, limit }), `${p.slug}: shelf (${limit})`);
        const ref = slugRef(p.slug);
        const row = (await runBundle(db, {
          favorites: jsonRows(savedEpisodesQuery(db, { profileId: ref, kind: "favorite", limit: sql`greatest(1, ${limit})` }), sql`s.n`),
          ratings: jsonRows(profileRatingsQuery(db, { profileId: ref, limit }), sql`s.n`),
          notes: jsonRows(profileCommentsQuery(db, { profileId: ref, limit }), sql`s.n`),
        })) as Row;
        assert.deepStrictEqual(row.favorites.map(toWatchlistItem), favorites, `${p.slug}: favourites in a bundle`);
        assert.deepStrictEqual(row.ratings.map(toProfileEpisodeRating), shelf.ratings, `${p.slug}: ratings in a bundle`);
        assert.deepStrictEqual(row.notes.map(toProfileEpisodeComment), shelf.notes, `${p.slug}: comments in a bundle`);
        compared += favorites.length + shelf.ratings.length + shelf.notes.length;
      }
      assert.deepStrictEqual(await listWatchlist(db, { profileId: p.id }), { items: await old.listSavedEpisodes(db, { profileId: p.id, kind: "watchlist", limit: 24 }) }, `${p.slug}: watchlist`);
    }
    assert.ok(compared > 20, `compared real rows (${compared})`);
  });
}
