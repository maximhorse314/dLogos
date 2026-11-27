// The one catalog write against real SQL (demo mode's PGlite), seen through the podcast index's
// detection variant (`detectNewEpisodes`) and the catalog sync (`syncPodcastEpisodes`).
// `npm run test:pglite`. Each test makes its own show, so the demo rows never mix in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, inArray } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { appConfigs, episodeJobs, episodes, podcastTracking, podcasts } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { BULK_INSERT_THRESHOLD } from "@/services/episodes/catalog";
import { detectNewEpisodes, listRssEpisodes, queueRealtimeTranscripts, syncPodcastEpisodes } from "@/services/episodes";

let seq = 0;
const tag = () => `pi-d-${process.pid}-${++seq}`;
const NOW = new Date();
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toUTCString();

type Item = { guid: string; title: string; date?: string; description?: string; image?: string };
const RSS = (items: Item[], hub?: string) => `<?xml version="1.0"?><rss xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Feed</title>
${hub ? `<atom:link rel="hub" href="${hub}"/><atom:link rel="self" href="https://feed.test/self"/>` : ""}
${items
  .map(
    (i) =>
      `<item><guid>${i.guid}</guid><title>${i.title}</title>${i.date ? `<pubDate>${i.date}</pubDate>` : ""}${i.description ? `<description>${i.description}</description>` : ""}${
        i.image ? `<itunes:image href="${i.image}"/>` : ""
      }<enclosure url="https://audio.test/${i.guid}.mp3"/></item>`,
  )
  .join("\n")}
</channel></rss>`;

async function settings(transcription: boolean) {
  const db = await getDemoDb();
  const value = JSON.stringify({
    enabled: true,
    detection: { enabled: true, maxChecksPerMinute: 120, batchSize: 10, websub: false },
    ...(transcription
      ? {
          transcription: {
            enabled: true,
            vendor: "deepgram",
            model: "nova-3",
            keyterms: true,
            concurrency: 2,
            dailyBudgetUsd: 16,
            onDemandDailyBudgetUsd: 10,
            backfillEnabled: false,
            backfillDailyBudgetUsd: 120,
            ratesUsdPerMin: { deepgram: 0.0043, deepgramKeyterms: 0.0013 },
          },
        }
      : {}),
  });
  await db.insert(appConfigs).values({ key: "podcast_index_settings", value }).onConflictDoUpdate({ target: appConfigs.key, set: { value } });
}

async function show(tracking?: { transcribe: boolean; tier: "realtime" | "standard" | "paused" }) {
  const db = await getDemoDb();
  const slug = tag();
  const [row] = await db.insert(podcasts).values({ name: `Show ${slug}`, slug, feedUrl: `https://feed.test/${slug}` }).returning({ id: podcasts.id });
  if (tracking) {
    await db.insert(podcastTracking).values({ podcastId: row.id, tier: tracking.tier, reason: "manual", transcribe: tracking.transcribe, feedUrl: "https://feed.test/x", pollIntervalS: 180 });
  }
  return row.id;
}

async function stored(podcastId: string, rows: Array<{ guid: string; title?: string; datePublished?: string; description?: string; imageUrl?: string }>) {
  const db = await getDemoDb();
  return db
    .insert(episodes)
    .values(rows.map((r, i) => ({ podcastId, guid: r.guid, slug: `${tag()}-${i}`, title: r.title ?? `Ep ${r.guid}`, datePublished: r.datePublished, description: r.description, imageUrl: r.imageUrl, audioUrl: `https://audio.test/${r.guid}.mp3` })))
    .returning({ id: episodes.id, guid: episodes.guid });
}

const rowsOf = async (podcastId: string) => {
  const db = await getDemoDb();
  return db
    .select({ id: episodes.id, guid: episodes.guid, title: episodes.title, slug: episodes.slug, firstSeenAt: episodes.firstSeenAt, status: episodes.transcriptStatus, description: episodes.description, imageUrl: episodes.imageUrl })
    .from(episodes)
    .where(eq(episodes.podcastId, podcastId));
};
const jobsOf = async (ids: string[]) => {
  const db = await getDemoDb();
  if (ids.length === 0) return [];
  return db.select({ episodeId: episodeJobs.episodeId, jobType: episodeJobs.jobType, priority: episodeJobs.priority, payload: episodeJobs.payload }).from(episodeJobs).where(inArray(episodeJobs.episodeId, ids));
};

test("a detection stamps first_seen_at and queues a realtime transcript for a fresh episode of a transcribed show", async () => {
  const db = await getDemoDb();
  await settings(true);
  const pod = await show({ transcribe: true, tier: "realtime" });
  await stored(pod, [{ guid: "old" }]);
  const r = await detectNewEpisodes(db, {
    podcastId: pod,
    xml: RSS([{ guid: "fresh", title: "Fresh", date: hoursAgo(2) }, { guid: "stale", title: "Stale", date: hoursAgo(24 * 30) }, { guid: "old", title: "Ep old" }], "https://hub.test/"),
    now: NOW,
  });
  assert.equal(r.inserted, 2);
  assert.equal(r.enqueued, 1);
  assert.equal(r.hubUrl, "https://hub.test/");
  assert.equal(r.selfUrl, "https://feed.test/self");
  assert.equal(r.firstSync, false);
  const rows = await rowsOf(pod);
  const fresh = rows.find((x) => x.guid === "fresh")!;
  const stale = rows.find((x) => x.guid === "stale")!;
  assert.equal(Date.parse(fresh.firstSeenAt!), NOW.getTime(), "a detection is stamped");
  assert.ok(stale.firstSeenAt, "an old episode found now is still a detection, just not news for the realtime lane");
  assert.equal(fresh.status, "queued");
  assert.equal(stale.status, "none");
  assert.deepEqual(await jobsOf([fresh.id, stale.id]), [{ episodeId: fresh.id, jobType: "transcript", priority: 100, payload: { lane: "realtime", mode: "transcript_only" } }]);
  const [synced] = await db.select({ at: podcasts.lastEpisodesSyncedAt }).from(podcasts).where(eq(podcasts.id, pod));
  assert.ok(synced.at, "the show's catalog is stamped as synced");
});

test("no realtime job for an untracked, untranscribed or paused show, or while transcription is off", async () => {
  const db = await getDemoDb();
  await settings(true);
  for (const tracking of [undefined, { transcribe: false, tier: "realtime" as const }, { transcribe: true, tier: "paused" as const }]) {
    const pod = await show(tracking);
    await stored(pod, [{ guid: "old" }]);
    const r = await detectNewEpisodes(db, { podcastId: pod, xml: RSS([{ guid: "n", title: "New", date: hoursAgo(1) }]), now: NOW });
    assert.equal(r.inserted, 1);
    assert.equal(r.enqueued, 0);
    assert.deepEqual(await jobsOf(r.insertedIds), []);
  }
  await settings(false);
  const pod = await show({ transcribe: true, tier: "realtime" });
  await stored(pod, [{ guid: "old" }]);
  const r = await detectNewEpisodes(db, { podcastId: pod, xml: RSS([{ guid: "n", title: "New", date: hoursAgo(1) }]), now: NOW });
  assert.equal(r.enqueued, 0, "the realtime lane is off without the transcription section");
  await settings(true);
});

test("a first sync and a bulk insert are catalog, not news: no first_seen_at, nothing queued", async () => {
  const db = await getDemoDb();
  await settings(true);
  const first = await show({ transcribe: true, tier: "realtime" });
  const r1 = await detectNewEpisodes(db, { podcastId: first, xml: RSS([{ guid: "a", title: "A", date: hoursAgo(1) }]), now: NOW });
  assert.equal(r1.firstSync, true);
  assert.equal(r1.enqueued, 0);
  assert.equal((await rowsOf(first))[0].firstSeenAt, null);

  const known = await show({ transcribe: true, tier: "realtime" });
  await stored(known, [{ guid: "old" }]);
  const many = Array.from({ length: BULK_INSERT_THRESHOLD + 1 }, (_, i) => ({ guid: `n${i}`, title: `N ${i}`, date: hoursAgo(1) }));
  const r2 = await detectNewEpisodes(db, { podcastId: known, xml: RSS(many), now: NOW });
  assert.equal(r2.bulk, true);
  assert.equal(r2.enqueued, 0);
  assert.ok((await rowsOf(known)).every((x) => x.firstSeenAt === null));
});

test("heals a CDATA-wrapped guid and a re-guided episode instead of inserting duplicates", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const [wrapped, moved] = await stored(pod, [
    { guid: "<![CDATA[x1]]>", title: "Wrapped" },
    { guid: "old-guid", title: "Ep 7: Hello", datePublished: "2026-10-01T10:00:00Z" },
  ]);
  const r = await detectNewEpisodes(db, {
    podcastId: pod,
    xml: RSS([{ guid: "x1", title: "Wrapped" }, { guid: "new-guid", title: "Ep 7: Hello", date: "Thu, 01 Oct 2026 10:30:00 GMT" }]),
    now: NOW,
  });
  assert.equal(r.inserted, 0);
  assert.equal(r.healed, 2);
  const rows = await rowsOf(pod);
  assert.equal(rows.length, 2);
  assert.equal(rows.find((x) => x.id === wrapped.id)?.guid, "x1");
  assert.equal(rows.find((x) => x.id === moved.id)?.guid, "new-guid");
});

test("an unchanged episode costs no write; a changed field is patched and an omitted one is never nulled", async () => {
  const db = await getDemoDb();
  const pod = await show();
  await stored(pod, [{ guid: "a", title: "Same", description: "kept", imageUrl: "https://img.test/a.jpg" }]);
  const same = await detectNewEpisodes(db, { podcastId: pod, xml: RSS([{ guid: "a", title: "Same", description: "kept", image: "https://img.test/a.jpg" }]), now: NOW });
  assert.equal(same.updated, 0);
  const changed = await detectNewEpisodes(db, { podcastId: pod, xml: RSS([{ guid: "a", title: "Renamed" }]), now: NOW });
  assert.equal(changed.updated, 1);
  const [row] = await rowsOf(pod);
  assert.equal(row.title, "Renamed");
  assert.equal(row.description, "kept", "the feed omitted it this time");
  assert.equal(row.imageUrl, "https://img.test/a.jpg");
});

test("a page that is not a feed is feed_unreadable and writes nothing", async () => {
  const db = await getDemoDb();
  const pod = await show();
  await assert.rejects(
    detectNewEpisodes(db, { podcastId: pod, xml: "<html>Just a moment...</html>", now: NOW }),
    (e: unknown) => isAppError(e) && e.code === "feed_unreadable",
  );
  assert.equal((await rowsOf(pod)).length, 0);
  const [row] = await db.select({ at: podcasts.lastEpisodesSyncedAt }).from(podcasts).where(eq(podcasts.id, pod));
  assert.equal(row.at, null);
});

test("two syncs racing on the same new episode store it once and neither throws", async () => {
  const db = await getDemoDb();
  const pod = await show();
  await stored(pod, [{ guid: "old" }]);
  const xml = RSS([{ guid: "race", title: "Race", date: hoursAgo(1) }, { guid: "old", title: "Ep old" }]);
  const [a, b] = await Promise.all([detectNewEpisodes(db, { podcastId: pod, xml, now: NOW }), detectNewEpisodes(db, { podcastId: pod, xml, now: NOW })]);
  assert.equal(a.inserted + b.inserted, 1);
  assert.equal((await rowsOf(pod)).filter((x) => x.guid === "race").length, 1);
});

test("queueRealtimeTranscripts skips a live job and counts only what it queued", async () => {
  const db = await getDemoDb();
  await settings(true);
  const pod = await show({ transcribe: true, tier: "standard" });
  const [e1, e2] = await stored(pod, [{ guid: "q1" }, { guid: "q2" }]);
  await db.insert(episodeJobs).values({ episodeId: e1.id, jobType: "transcript" });
  assert.equal(await queueRealtimeTranscripts(db, { podcastId: pod, episodeIds: [e1.id, e2.id] }), 1);
  assert.equal((await jobsOf([e1.id, e2.id])).length, 2);
  assert.equal(await queueRealtimeTranscripts(db, { podcastId: pod, episodeIds: [] }), 0);
});

test("a read path's catalog sync is a detection too; the stored description is whole and the list shows a blurb", async () => {
  const db = await getDemoDb();
  await settings(true);
  const untracked = await show();
  const tracked = await show({ transcribe: true, tier: "standard" });
  const long = "x".repeat(2000);
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response(RSS([{ guid: "new", title: "New", date: hoursAgo(1), description: long }, { guid: "old", title: "Ep old" }]))) as typeof fetch;
  try {
    for (const pod of [untracked, tracked]) {
      await stored(pod, [{ guid: "old" }]);
      assert.deepEqual(await syncPodcastEpisodes(db, { id: pod, feed_url: "https://feed.test/s" }), { synced: 2 });
    }
  } finally {
    globalThis.fetch = real;
  }

  const plain = (await rowsOf(untracked)).find((x) => x.guid === "new")!;
  assert.ok(plain.firstSeenAt, "an episode a page view finds first is a detection");
  assert.equal(plain.description?.length, 2000);
  assert.equal((await jobsOf([plain.id])).length, 0, "an untracked show queues nothing");

  const news = (await rowsOf(tracked)).find((x) => x.guid === "new")!;
  assert.deepEqual(await jobsOf([news.id]), [{ episodeId: news.id, jobType: "transcript", priority: 100, payload: { lane: "realtime", mode: "transcript_only" } }], "a page view before the checker's poll keeps the realtime transcript");

  const listed = await listRssEpisodes(db, { podcastId: untracked, page: 1, limit: 5 });
  assert.equal(listed.episodes.find((e) => e.guid === "new")?.description, `${"x".repeat(300)}…`);
  const [synced] = await db.select({ at: podcasts.lastEpisodesSyncedAt }).from(podcasts).where(and(eq(podcasts.id, untracked)));
  assert.ok(synced.at);
});
