// A show's episode list through its builder (`rssEpisodesColumns`, one statement: dated rows in the
// index's order, then the undated tail) returns the pages the read before it returned
// (`_oracle/catalog.ts`, frozen 2026-10-21) for every page size and page, both drivers; a show never
// synced is listed from its live feed (the runner's, `toRssEpisodesPage` with a feed in hand), and an
// unknown show is `podcast_not_found`. `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { runBundle } from "@/db/bundle";
import { listRssEpisodes, rssEpisodesColumns, toRssEpisodesPage } from "@/services/episodes";
import { listRssEpisodes as oldList } from "./_oracle/catalog";
import { serveOverTcp } from "./_wire";

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
let shows: string[] = [];
const fid = (n: number) => `f2000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  shows = ((await demo.execute(sql`select id from podcasts order by id`)) as unknown as { rows: { id: string }[] }).rows.map((r) => r.id);
  // One show with dated and undated episodes, two on the same date, and a breakdown on one.
  const show = shows[0];
  await demo.execute(sql`insert into episodes (id, podcast_id, guid, slug, title, date_published, transcript_status) values
    (${fid(1)}, ${show}, 'c-1', 'c-one', 'One', '2026-10-01 10:00:00+00', 'ready'),
    (${fid(2)}, ${show}, 'c-2', 'c-two', 'Two', '2026-10-01 10:00:00+00', 'none'),
    (${fid(3)}, ${show}, 'c-3', 'c-three', 'Three', null, 'none'),
    (${fid(4)}, ${show}, 'c-4', 'c-four', 'Four', null, 'none'),
    (${fid(5)}, ${show}, 'c-5', 'c-five', 'Five', '2026-09-01 10:00:00+00', 'none')`);
  await demo.execute(sql`insert into episode_takeaways (id, episode_id, text, position) values (${fid(10)}, ${fid(1)}, 'A point', 0)`);
  // A show never synced, with a feed.
  await demo.execute(sql`update podcasts set feed_url = 'https://feed.test/rss' where id = ${shows[1]}`);
  await demo.execute(sql`delete from episodes where podcast_id = ${shows[1]}`);
});

after(async () => {
  await (live as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  await stop();
});

test("every show's pages, every size: as before, both drivers", async () => {
  let rows = 0;
  for (const db of [demo, live]) {
    for (const podcastId of shows.filter((id) => id !== shows[1])) {
      for (const limit of [1, 2, 5, 12]) {
        for (const page of [1, 2, 3, 4]) {
          const before = await oldList(db, { podcastId, page, limit });
          rows += before.episodes.length;
          assert.deepEqual(await listRssEpisodes(db, { podcastId, page, limit }), before, `${podcastId} page ${page} of ${limit}`);
        }
      }
    }
  }
  assert.ok(rows > 0, "pages with rows were compared");
});

test("a show never synced is listed from its live feed; an unknown show is podcast_not_found", async () => {
  const feed = Array.from({ length: 7 }, (_, i) => ({ guid: `g${i}`, title: `Feed ${i}` }));
  const query = { podcastId: shows[1], page: 2, limit: 3 };
  const page = await toRssEpisodesPage((await runBundle(demo, rssEpisodesColumns(demo, query))) as Record<string, unknown>, query, async (url) => {
    assert.equal(url, "https://feed.test/rss");
    return feed;
  });
  assert.deepEqual(page, { episodes: feed.slice(3, 6), pagination: { page: 2, limit: 3, total_count: 7, total_pages: 3, has_more: true } });
  await assert.rejects(listRssEpisodes(demo, { podcastId: "00000000-0000-4000-8000-000000000000", page: 1, limit: 3 }), /podcast_not_found/);
});
