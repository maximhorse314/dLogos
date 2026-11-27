// The episode-video sweep's data (services/episodes/videos.ts, run by ops-runner's
// episode-video-resolve job, and the sync-watched route) against real SQL (PGlite, demo schema): the
// watch set (podcast_tracking.resolve_video), the pending
// episodes and the recheck window, the channel id cache and each episode's answer.
// `npm run test:pglite`; each file runs in its own process, so the rows below reach no other file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { episodes, podcastTracking, podcasts } from "@/db/schema";
import { listEpisodesAwaitingVideo, listVideoWatchShows, recordEpisodeVideo, saveYoutubeChannelId } from "@/services/episodes";

const SHOW = "00000000-0000-4000-9500-000000000001";
const day = 86_400_000;
const at = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
const window = () => ({
  podcastIds: [SHOW],
  publishedSince: at(45 * day),
  publishedUntil: at(0),
  recheckBefore: at(day),
  recheckFloor: at(7 * day),
  limit: 50,
});

const tracked = (podcastId: string, resolveVideo = true) => ({ podcastId, tier: "standard", reason: "video", resolveVideo, feedUrl: "https://feeds.example.com/t", pollIntervalS: 21600 });

async function seed() {
  const db = await getDemoDb();
  await db
    .insert(podcasts)
    .values({ id: SHOW, name: "Video Show", slug: "video-show-vs0001", feedUrl: "https://feeds.example.com/video", youtubeChannelUrl: "https://youtube.com/@videoshow" })
    .onConflictDoNothing();
  await db.insert(podcastTracking).values(tracked(SHOW)).onConflictDoNothing();
  const ep = (n: number, values: Partial<typeof episodes.$inferInsert>) => ({ id: `00000000-0000-4000-9500-00000000010${n}`, podcastId: SHOW, guid: `g${n}`, slug: `video-show-episode-${n}`, title: `Episode ${n}`, ...values });
  await db
    .insert(episodes)
    .values([
      ep(1, { datePublished: at(2 * day) }), // never checked: pending
      ep(2, { datePublished: at(3 * day), youtubeCheckedAt: at(2 * day) }), // young miss checked 2 days ago: rechecked
      ep(3, { datePublished: at(20 * day), youtubeCheckedAt: at(2 * day) }), // old miss: out of the recheck window
      ep(4, { datePublished: at(day), youtubeUrl: "https://www.youtube.com/watch?v=x" }), // resolved
      ep(5, { datePublished: at(-day) }), // future-dated
      ep(6, { datePublished: at(100 * day) }), // back catalog
    ])
    .onConflictDoNothing();
  return db;
}

test("the watch set and the pending episodes, newest first, inside both windows", async () => {
  const db = await seed();
  const shows = await listVideoWatchShows(db);
  const show = shows.find((s) => s.id === SHOW);
  assert.equal(show?.youtube_channel_url, "https://youtube.com/@videoshow");
  const pending = await listEpisodesAwaitingVideo(db, window());
  assert.deepEqual(pending.map((e) => e.guid), ["g1", "g2"]);
  assert.equal(pending[0].podcast_id, SHOW);
  assert.match(pending[0].date_published ?? "", /Z$/);
});

test("an answer stamps the check; a found video leaves the queue, a miss waits for the recheck", async () => {
  const db = await seed();
  await recordEpisodeVideo(db, { episodeId: "00000000-0000-4000-9500-000000000101", video: { id: "vid1", source: "rss" } });
  const [found] = await db.select().from(episodes).where(eq(episodes.guid, "g1"));
  assert.equal(found.youtubeUrl, "https://www.youtube.com/watch?v=vid1");
  assert.equal(found.youtubeSource, "rss");
  assert.ok(found.youtubeCheckedAt);

  await recordEpisodeVideo(db, { episodeId: "00000000-0000-4000-9500-000000000102", video: null });
  const [missed] = await db.select().from(episodes).where(eq(episodes.guid, "g2"));
  assert.equal(missed.youtubeUrl, null);
  assert.deepEqual((await listEpisodesAwaitingVideo(db, window())).map((e) => e.guid), []);

  await saveYoutubeChannelId(db, { podcastId: SHOW, channelId: "UC123" });
  assert.equal((await listVideoWatchShows(db)).find((s) => s.id === SHOW)?.youtube_channel_id, "UC123");
});

test("the watch set is podcast_tracking.resolve_video with a feed, stalest catalog first, the limit when given", async () => {
  const db = await seed();
  const add = async (n: number, values: Partial<typeof podcasts.$inferInsert>, resolveVideo = true, track = true) => {
    const id = `00000000-0000-4000-9500-00000000020${n}`;
    await db.insert(podcasts).values({ id, name: `Show ${n}`, slug: `watch-show-${n}`, ...values }).onConflictDoNothing();
    if (track) await db.insert(podcastTracking).values(tracked(id, resolveVideo)).onConflictDoNothing();
    return id;
  };
  const old = await add(1, { feedUrl: "https://f/1", lastEpisodesSyncedAt: at(3 * day) });
  const fresh = await add(2, { feedUrl: "https://f/2", lastEpisodesSyncedAt: at(0), episodeAutoProcess: true });
  const off = await add(3, { feedUrl: "https://f/3" }, false);
  const noFeed = await add(4, {});
  const flagOnly = await add(5, { feedUrl: "https://f/5", episodeWatch: true }, true, false);

  const ids = (await listVideoWatchShows(db)).map((s) => s.id);
  assert.ok(ids.includes(SHOW) && ids.includes(old) && ids.includes(fresh));
  assert.ok(![off, noFeed, flagOnly].some((id) => ids.includes(id)), "resolve_video off, no feed, or only the old episode_watch flag: not watched");
  assert.ok(ids.indexOf(SHOW) < ids.indexOf(old) && ids.indexOf(old) < ids.indexOf(fresh), "never synced, then the stalest");
  assert.equal((await listVideoWatchShows(db)).find((s) => s.id === fresh)?.episode_auto_process, true);
  assert.deepEqual((await listVideoWatchShows(db, { limit: 2 })).map((s) => s.id), ids.slice(0, 2));
});
