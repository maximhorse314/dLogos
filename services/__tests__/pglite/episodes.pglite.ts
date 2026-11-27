// services/episodes against real SQL: demo mode's PGlite database (generated schema + demo
// fixtures). `npm run test:pglite`. Each test inserts its own show and episodes, so the demo rows
// and the other tests' rows never mix into an assertion.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import {
  appConfigs,
  episodeChapters,
  episodeClaims,
  episodeCommentReports,
  episodeJobs,
  episodeRatings,
  episodeSaves,
  episodeTakeaways,
  episodeTranscriptSegments,
  episodes,
  notifications,
  partnerApiRequests,
  partnerApiTokens,
  podcastTracking,
  podcasts,
  profiles,
} from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { EPISODE_CATALOG_SYNC_MODE_KEY } from "@/services/appConfig";
import { hashPartnerToken } from "@/services/partnerTokens";
import {
  getCampaignGuest,
  getEpisodeBreakdown,
  getEpisodeProcessing,
  getEpisodeRatings,
  getFeaturedEpisodesForEdit,
  getPartnerEpisode,
  getViewerEpisode,
  likeComment,
  listEpisodeComments,
  listFeaturedEpisodes,
  listLatestEpisodes,
  listMoreEpisodes,
  listProcessedEpisodes,
  listRssEpisodes,
  listSitemapEpisodes,
  listVideoWatchShows,
  listViewerFavoriteEpisodes,
  listViewerLikedComments,
  listWatchlist,
  notifyCommentReply,
  postComment,
  queueEpisodeProcessing,
  queueFullProcessing,
  rateEpisode,
  readTranscriptPage,
  refreshEpisodeCatalog,
  syncEpisodeCatalogOnMiss,
  reportComment,
  requestEpisodeBreakdown,
  saveEpisode,
  syncPodcastCatalogs,
  syncPodcastEpisodes,
  unlikeComment,
  unsaveEpisode,
} from "@/services/episodes";
import { liveChainJobsNeedingFull } from "@/services/episodes/processing";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const demoEpisode = (FIXTURES.episodes as Row[])[0];
const isCode = (code: string) => (e: unknown) => isAppError(e) && e.code === code;

let seq = 0;
const tag = () => `p5-${process.pid}-${++seq}`;

async function show(over: Partial<typeof podcasts.$inferInsert> = {}) {
  const db = await getDemoDb();
  const slug = tag();
  const [row] = await db.insert(podcasts).values({ name: `Show ${slug}`, slug, ...over }).returning({ id: podcasts.id, slug: podcasts.slug });
  return row;
}

async function person(first: string, over: Partial<typeof profiles.$inferInsert> = {}) {
  const db = await getDemoDb();
  const slug = tag();
  const [row] = await db.insert(profiles).values({ slug, email: `${slug}@test.invalid`, firstName: first, lastName: "Test", ...over }).returning({ id: profiles.id, slug: profiles.slug });
  return row;
}

async function episode(podcastId: string, over: Partial<typeof episodes.$inferInsert> = {}) {
  const db = await getDemoDb();
  const slug = tag();
  const [row] = await db
    .insert(episodes)
    .values({ podcastId, guid: `guid-${slug}`, slug, title: `Episode ${slug}`, ...over })
    .returning({ id: episodes.id, slug: episodes.slug, guid: episodes.guid });
  return row;
}

/** drizzle-kit mangles `partner_api_tokens.scopes`' default, so PGlite skips the partner tables (P4's partnerApi.pglite.ts). */
async function partnerTables() {
  const db = await getDemoDb();
  await db.execute(sql`create table if not exists partner_api_tokens (
    id uuid primary key default gen_random_uuid(), name text not null, token_prefix text not null, token_hash text not null unique,
    scopes text[] not null default array['episodes:process'], daily_request_cap integer not null default 25 check (daily_request_cap > 0),
    created_by text not null, created_at timestamptz not null default now(), revoked_at timestamptz, last_used_at timestamptz)`);
  await db.execute(sql`create table if not exists partner_api_requests (
    id uuid primary key default gen_random_uuid(), token_id uuid not null references partner_api_tokens(id) on delete cascade,
    episode_id uuid references episodes(id) on delete set null, created_at timestamptz not null default now())`);
  return db;
}

/** `notifications.from` defaults to `auth.uid()`, which PGlite lacks, so its CREATE is skipped; created here as the migration does, minus that default. */
/** The demo PGlite has `notifications` (db/demo.ts stubs auth.uid()); its `to` references auth.users, so a recipient is seeded there. */
async function withAuthUser(id: string) {
  const db = await getDemoDb();
  await db.execute(sql`insert into auth.users (id) values (${id}) on conflict do nothing`);
  return db;
}

const RSS = (items: { guid: string; title: string; date?: string }[]) => `<?xml version="1.0"?><rss><channel><title>Feed</title>
${items.map((i) => `<item><guid>${i.guid}</guid><title>${i.title}</title>${i.date ? `<pubDate>${i.date}</pubDate>` : ""}</item>`).join("\n")}
</channel></rss>`;

function stubFeed(body: string, status = 200) {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response(body, { status })) as typeof fetch;
  return () => {
    globalThis.fetch = real;
  };
}

// ─── The page's reads ───────────────────────────────────────────────────────

test("the demo episode's breakdown is loaded and read in position order", async () => {
  const b = await getEpisodeBreakdown(await getDemoDb(), { episodeId: demoEpisode.id as string });
  assert.equal(b.takeaways.length, (FIXTURES.episode_takeaways as Row[]).length, "every takeaway row");
  assert.equal(b.chapters.length, (FIXTURES.episode_chapters as Row[]).length, "every chapter row");
  assert.equal(b.claims.length, (FIXTURES.episode_claims as Row[]).length, "every claim row");
  assert.deepEqual(b.takeaways.map((t) => t.position), [...b.takeaways.map((t) => t.position)].sort((x, y) => x - y));
  assert.equal(typeof b.claims[0].source_name, "string");
});

test("ratings: the average to one decimal, the count, and the written reviews newest first with their authors", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const ep = await episode(pod.id);
  const [a, b] = [await person("Ann"), await person("Bo")];
  await db.insert(episodeRatings).values([
    { episodeId: ep.id, profileId: a.id, stars: "4.5", review: "Great", createdAt: "2026-01-01T00:00:00Z" },
    { episodeId: ep.id, profileId: b.id, stars: "3", review: null },
  ]);
  const r = await getEpisodeRatings(db, { episodeId: ep.id });
  assert.equal(r.count, 2);
  assert.equal(r.average, 3.8);
  assert.equal(r.reviews.length, 1);
  assert.deepEqual(r.reviews[0].author, { id: a.id, name: "Ann Test", username: null, image_url: null });
  assert.equal(r.reviews[0].stars, 4.5);
  assert.deepEqual(await getEpisodeRatings(db, { episodeId: randomUUID() }), { average: null, count: 0, reviews: [] });
});

test("the campaign guest by profile id, none without one", async () => {
  const db = await getDemoDb();
  const guest = await person("Gus");
  assert.deepEqual(await getCampaignGuest(db, { profileId: guest.id }), { slug: guest.slug, name: "Gus Test", imageUrl: null });
  assert.equal(await getCampaignGuest(db, { profileId: null }), null);
});

test("comments: newest first, with like counts and each author's rating; the viewer's likes; like and unlike are idempotent", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const ep = await episode(pod.id);
  const [a, b] = [await person("Ann"), await person("Bo")];
  const first = await postComment(db, { episodeId: ep.id, profileId: a.id, content: "First", timestampMs: 1000, parentCommentId: null });
  const reply = await postComment(db, { episodeId: ep.id, profileId: b.id, content: "Reply", timestampMs: null, parentCommentId: first.id });
  await db.insert(episodeRatings).values({ episodeId: ep.id, profileId: a.id, stars: "5" });
  await likeComment(db, { commentId: first.id, profileId: b.id });
  await likeComment(db, { commentId: first.id, profileId: b.id });
  await likeComment(db, { commentId: first.id, profileId: a.id });

  const rows = await listEpisodeComments(db, { episodeId: ep.id });
  assert.equal(rows.length, 2);
  const top = rows.find((r) => r.id === first.id)!;
  assert.equal(top.likes_count, 2);
  assert.equal(top.timestamp_ms, 1000);
  assert.equal(top.author.rating, 5);
  assert.equal(top.author.name, "Ann Test");
  assert.equal(rows.find((r) => r.id === reply.id)!.parent_comment_id, first.id);

  assert.deepEqual(await listViewerLikedComments(db, { profileId: b.id, commentIds: [first.id, reply.id] }), [first.id]);
  assert.deepEqual(await unlikeComment(db, { commentId: first.id, profileId: b.id }), { liked: false });
  assert.deepEqual(await listViewerLikedComments(db, { profileId: b.id, commentIds: [first.id] }), []);
  assert.deepEqual(await listViewerLikedComments(db, { profileId: null, commentIds: [first.id] }), []);
});

test("a reply must answer a top-level comment of the same episode", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const [ep, other] = [await episode(pod.id), await episode(pod.id)];
  const a = await person("Ann");
  const top = await postComment(db, { episodeId: ep.id, profileId: a.id, content: "Top", timestampMs: null, parentCommentId: null });
  const reply = await postComment(db, { episodeId: ep.id, profileId: a.id, content: "Reply", timestampMs: null, parentCommentId: top.id });
  const bad = (parentCommentId: string, episodeId = ep.id) => postComment(db, { episodeId, profileId: a.id, content: "x", timestampMs: null, parentCommentId });
  await assert.rejects(bad(reply.id), isCode("invalid_parent_comment"));
  await assert.rejects(bad(top.id, other.id), isCode("invalid_parent_comment"));
  await assert.rejects(bad(randomUUID()), isCode("invalid_parent_comment"));
});

test("a reply notifies the parent's author (with a Supabase user), never a self-reply", async () => {
  const authUser = randomUUID();
  const db = await withAuthUser(authUser);
  const pod = await show();
  const ep = await episode(pod.id);
  const [author, replier] = [await person("Ann", { supabaseUserId: authUser }), await person("Bo")];
  const top = await postComment(db, { episodeId: ep.id, profileId: author.id, content: "A long thought", timestampMs: null, parentCommentId: null });
  assert.equal(await notifyCommentReply(db, { episodeId: ep.id, parentCommentId: top.id, replierProfileId: author.id }), false);
  assert.equal(await notifyCommentReply(db, { episodeId: ep.id, parentCommentId: top.id, replierProfileId: replier.id }), true);
  const sent = await db.select().from(notifications).where(eq(notifications.to, authUser));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, "EPISODE_COMMENT_REPLY");
  assert.deepEqual(sent[0].metadata, { podcast_slug: pod.slug, episode_slug: ep.slug, episode_title: `Episode ${ep.slug}`, replier_name: "Bo Test", comment_excerpt: "A long thought" });
});

test("a report is recorded once per reporter, with what the moderation ping says; a gone comment is comment_not_found", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const ep = await episode(pod.id);
  const [a, b] = [await person("Ann"), await person("Bo")];
  const c = await postComment(db, { episodeId: ep.id, profileId: a.id, content: "Spam", timestampMs: null, parentCommentId: null });
  const first = await reportComment(db, { commentId: c.id, profileId: b.id, reason: "spam" });
  assert.deepEqual(first, { isNew: true, commentId: c.id, content: "Spam", authorName: "Ann Test", episodeTitle: `Episode ${ep.slug}`, episodePath: `/podcasts/${pod.slug}/episodes/${ep.slug}` });
  assert.equal((await reportComment(db, { commentId: c.id, profileId: b.id, reason: null })).isNew, false);
  assert.equal((await db.select().from(episodeCommentReports).where(eq(episodeCommentReports.commentId, c.id))).length, 1);
  await assert.rejects(reportComment(db, { commentId: randomUUID(), profileId: b.id, reason: null }), isCode("comment_not_found"));
});

test("saves, ratings and the viewer's state; the watchlist is the owner's, newest first", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const [ep, ep2] = [await episode(pod.id), await episode(pod.id)];
  const fan = await person("Fan", { username: "fan1" });
  await saveEpisode(db, { episodeId: ep.id, profileId: fan.id, kind: "favorite" });
  await saveEpisode(db, { episodeId: ep.id, profileId: fan.id, kind: "favorite" });
  await saveEpisode(db, { episodeId: ep.id, profileId: fan.id, kind: "watchlist" });
  await db.insert(episodeSaves).values({ episodeId: ep2.id, profileId: fan.id, kind: "watchlist", createdAt: "2020-01-01T00:00:00Z" });
  assert.deepEqual(await rateEpisode(db, { episodeId: ep.id, profileId: fan.id, stars: 4, review: "Good" }), { id: (await db.select({ id: episodeRatings.id }).from(episodeRatings).where(eq(episodeRatings.episodeId, ep.id)))[0].id, stars: 4, review: "Good" });
  const again = await rateEpisode(db, { episodeId: ep.id, profileId: fan.id, stars: 2.5, review: null });
  assert.equal(again.stars, 2.5);
  assert.equal((await db.select().from(episodeRatings).where(eq(episodeRatings.episodeId, ep.id))).length, 1, "a second rating replaces the first");

  assert.deepEqual(await getViewerEpisode(db, { profileId: fan.id, episodeId: ep.id }), {
    favorite: true,
    watchlist: true,
    myRating: { stars: 2.5, review: null },
    me: { name: "Fan Test", username: "fan1", imageUrl: null },
  });
  assert.deepEqual(await listViewerFavoriteEpisodes(db, { profileId: fan.id, episodeIds: [ep.id, ep2.id] }), [ep.id]);

  const { items } = await listWatchlist(db, { profileId: fan.id });
  assert.deepEqual(items.map((i) => i.episode.id), [ep.id, ep2.id]);
  assert.equal(items[0].episode.podcast?.slug, pod.slug);

  await unsaveEpisode(db, { episodeId: ep.id, profileId: fan.id, kind: "favorite" });
  assert.equal((await getViewerEpisode(db, { profileId: fan.id, episodeId: ep.id })).favorite, false);
  assert.deepEqual(await getViewerEpisode(db, { profileId: null, episodeId: ep.id }), { favorite: false, watchlist: false, myRating: null, me: null });
});

test("more episodes: the show's newest, undated last, less the current one", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const old = await episode(pod.id, { datePublished: "2020-01-01T00:00:00Z" });
  const recent = await episode(pod.id, { datePublished: "2024-01-01T00:00:00Z" });
  const undated = await episode(pod.id);
  const current = await episode(pod.id, { datePublished: "2023-01-01T00:00:00Z" });
  const more = await listMoreEpisodes(db, { podcastId: pod.id, episodeId: current.id });
  assert.deepEqual(more.map((e) => e.id), [recent.id, old.id, undated.id]);
});

test("the transcript in pages of 500, in segment order", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const ep = await episode(pod.id);
  await db.insert(episodeTranscriptSegments).values(Array.from({ length: 502 }, (_, i) => ({ episodeId: ep.id, idx: 501 - i, startMs: i * 10, text: `s${501 - i}` })));
  const p0 = await readTranscriptPage(db, { episodeId: ep.id, page: 0 });
  assert.equal(p0.segments.length, 500);
  assert.equal(p0.segments[0].idx, 0);
  assert.equal(p0.total, 502);
  assert.equal(p0.has_more, true);
  const p1 = await readTranscriptPage(db, { episodeId: ep.id, page: 1 });
  assert.deepEqual(p1.segments.map((s) => s.idx), [500, 501]);
  assert.equal(p1.has_more, false);
});

// ─── The worker pipeline ────────────────────────────────────────────────────

test("processing: not started → queued (once) → ready; an unknown episode is episode_not_found", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const ep = await episode(pod.id);
  assert.equal((await getEpisodeProcessing(db, { episodeId: ep.id })).status, "not_started");
  assert.deepEqual(await requestEpisodeBreakdown(db, { episodeId: ep.id }), { queued: true, already: false });
  assert.deepEqual(await requestEpisodeBreakdown(db, { episodeId: ep.id }), { queued: true, already: true });
  const queued = await getEpisodeProcessing(db, { episodeId: ep.id });
  assert.equal(queued.status, "queued");
  assert.deepEqual(queued.jobs, [{ job_type: "transcript", status: "queued", error: null }]);
  assert.deepEqual(await jobsOf(ep.id), [{ jobType: "transcript", status: "queued", priority: 80, payload: { lane: "on_demand", mode: "full" } }]);
  await db.update(episodeJobs).set({ status: "done" }).where(eq(episodeJobs.episodeId, ep.id));
  await db.update(episodes).set({ transcriptStatus: "ready" }).where(eq(episodes.id, ep.id));
  await db.insert(episodeChapters).values({ episodeId: ep.id, title: "Intro", startMs: 0 });
  const ready = await getEpisodeProcessing(db, { episodeId: ep.id });
  assert.equal(ready.status, "ready");
  assert.equal(ready.has_breakdown, true);
  assert.equal(ready.has_claims, false);
  await assert.rejects(getEpisodeProcessing(db, { episodeId: randomUUID() }), isCode("episode_not_found"));
  await assert.rejects(requestEpisodeBreakdown(db, { episodeId: randomUUID() }), isCode("episode_not_found"));
});

/** A live chain job as the feed sweep or an older build queued it. */
async function liveJob(episodeId: string, jobType: "transcript" | "speakers" | "breakdown", priority: number, payload: unknown) {
  const db = await getDemoDb();
  const [row] = await db.insert(episodeJobs).values({ episodeId, jobType, priority, payload }).returning({ id: episodeJobs.id });
  return row.id;
}

async function jobsOf(episodeId: string) {
  const db = await getDemoDb();
  return db
    .select({ jobType: episodeJobs.jobType, status: episodeJobs.status, priority: episodeJobs.priority, payload: episodeJobs.payload })
    .from(episodeJobs)
    .where(eq(episodeJobs.episodeId, episodeId))
    .orderBy(episodeJobs.jobType);
}

const SWEEP = { lane: "realtime", mode: "transcript_only" };
const FULL = { lane: "on_demand", mode: "full" };

test("full processing: a ready transcript queues only the breakdown, never a second paid transcription", async () => {
  const db = await getDemoDb();
  const ep = await episode((await show()).id, { transcriptStatus: "ready" });
  assert.deepEqual(await requestEpisodeBreakdown(db, { episodeId: ep.id }), { queued: true, already: false });
  assert.deepEqual(await jobsOf(ep.id), [{ jobType: "breakdown", status: "queued", priority: 80, payload: FULL }]);
  assert.equal(await queueFullProcessing(db, { episodeId: ep.id, transcriptReady: true }), "already_live", "a live breakdown makes it a no-op");
});

test("full processing: a live sweep transcript is upgraded to full, using the on-demand lane and keeping its higher priority", async () => {
  const db = await getDemoDb();
  const ep = await episode((await show()).id);
  await liveJob(ep.id, "transcript", 100, SWEEP);
  assert.deepEqual(await requestEpisodeBreakdown(db, { episodeId: ep.id }), { queued: true, already: true });
  assert.deepEqual(await jobsOf(ep.id), [{ jobType: "transcript", status: "queued", priority: 100, payload: FULL }]);
  assert.equal(await queueFullProcessing(db, { episodeId: ep.id, transcriptReady: false }), "already_live", "once full, nothing more");
});

test("full processing: a live backfill speakers job rises to the on-demand priority instead of a breakdown jumping ahead of it", async () => {
  const db = await getDemoDb();
  const ep = await episode((await show()).id, { transcriptStatus: "ready" });
  await liveJob(ep.id, "speakers", 10, { lane: "backfill", mode: "transcript_only" });
  assert.equal(await queueFullProcessing(db, { episodeId: ep.id, transcriptReady: true }), "upgraded");
  assert.deepEqual(await jobsOf(ep.id), [{ jobType: "speakers", status: "queued", priority: 80, payload: FULL }]);
});

test("full processing: a chain job that goes live between the read and the insert is upgraded, not dropped", async () => {
  const db = await getDemoDb();
  const ep = await episode((await show()).id);
  // The sweep's job lands just before our insert runs; the insert then meets the live-job index.
  let raced = false;
  const racing = new Proxy(db, {
    get(target, prop, receiver) {
      if (prop !== "transaction") return Reflect.get(target, prop, receiver);
      return (fn: (tx: typeof db) => Promise<unknown>) => target.transaction((tx) => fn(new Proxy(tx, {
        get(t, p, recv) {
          if (p !== "insert" || raced) return Reflect.get(t, p, recv);
          return (table: typeof episodeJobs) => ({
            values: (values: typeof episodeJobs.$inferInsert) => ({
              onConflictDoNothing: () => ({
                returning: async (fields: { id: typeof episodeJobs.id }) => {
                  raced = true;
                  await t.insert(episodeJobs).values({ episodeId: ep.id, jobType: "transcript", priority: 100, payload: SWEEP });
                  return t.insert(table).values(values).onConflictDoNothing().returning(fields);
                },
              }),
            }),
          });
        },
      }) as typeof db));
    },
  });
  assert.equal(await queueFullProcessing(racing, { episodeId: ep.id, transcriptReady: false }), "upgraded");
  assert.ok(raced);
  assert.deepEqual(await jobsOf(ep.id), [{ jobType: "transcript", status: "queued", priority: 100, payload: FULL }]);
});

test("the live chain jobs that would end without a breakdown, payloads read as their consumers read them", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const sweep = await episode(pod.id);
  const t1 = await liveJob(sweep.id, "transcript", 100, SWEEP);
  // Legacy speakers jobs without a payload are full, as the terminal service reads them.
  await liveJob(sweep.id, "speakers", 50, null);
  assert.deepEqual((await liveChainJobsNeedingFull(db, { episodeId: sweep.id })).map((j) => j.id).sort(), [t1].sort());
  const full = await episode(pod.id);
  // A transcript job with no payload predates the lanes: it reads as on_demand + full.
  await liveJob(full.id, "transcript", 50, null);
  await liveJob(full.id, "speakers", 80, FULL);
  assert.deepEqual(await liveChainJobsNeedingFull(db, { episodeId: full.id }), []);
});

// ─── The catalog ────────────────────────────────────────────────────────────

test("sync upserts the feed (a known guid keeps its slug), heals a CDATA-wrapped guid, stamps the show and auto-queues", async () => {
  const db = await getDemoDb();
  const pod = await show({ feedUrl: "https://feed.test/a" });
  const known = await episode(pod.id, { guid: "g-known", slug: "kept-slug", title: "Old title" });
  await episode(pod.id, { guid: "<![CDATA[g-wrapped]]>", slug: "wrapped-slug" });
  const restore = stubFeed(
    RSS([
      { guid: "g-known", title: "New title", date: "Mon, 01 Jan 2024 00:00:00 GMT" },
      { guid: "g-wrapped", title: "Wrapped" },
      { guid: "g-new", title: "Brand New" },
    ]),
  );
  try {
    assert.deepEqual(await syncPodcastEpisodes(db, { id: pod.id, feed_url: "https://feed.test/a", episode_auto_process: true }), { synced: 3 });
  } finally {
    restore();
  }
  const rows = await db.select({ guid: episodes.guid, slug: episodes.slug, title: episodes.title, id: episodes.id }).from(episodes).where(eq(episodes.podcastId, pod.id));
  assert.equal(rows.length, 3, "no duplicate of the wrapped row");
  assert.deepEqual(rows.find((r) => r.id === known.id), { guid: "g-known", slug: "kept-slug", title: "New title", id: known.id });
  assert.equal(rows.find((r) => r.guid === "g-wrapped")?.slug, "wrapped-slug");
  assert.ok(rows.find((r) => r.guid === "g-new")?.slug.startsWith("brand-new"));
  const [stamped] = await db.select({ at: podcasts.lastEpisodesSyncedAt }).from(podcasts).where(eq(podcasts.id, pod.id));
  assert.ok(stamped.at);
  const jobs = await db.select({ id: episodeJobs.id }).from(episodeJobs).innerJoin(episodes, eq(episodes.id, episodeJobs.episodeId)).where(eq(episodes.podcastId, pod.id));
  assert.equal(jobs.length, 3);
});

test("a dead feed rejects and writes nothing; a refresh syncs only a due show", async () => {
  const db = await getDemoDb();
  const pod = await show({ feedUrl: "https://feed.test/dead" });
  let restore = stubFeed("nope", 500);
  try {
    await assert.rejects(syncPodcastEpisodes(db, { id: pod.id, feed_url: "https://feed.test/dead" }), /Feed fetch failed: 500/);
  } finally {
    restore();
  }
  assert.equal((await db.select().from(episodes).where(eq(episodes.podcastId, pod.id))).length, 0);

  const due = await show({ feedUrl: "https://feed.test/due" });
  restore = stubFeed(RSS([{ guid: "x1", title: "One" }]));
  try {
    assert.deepEqual(await refreshEpisodeCatalog(db, { podcastId: due.id }), { synced: 1 });
    // Claimed in the database: the next visit, on any instance, is not due for 6 hours.
    assert.equal(await refreshEpisodeCatalog(db, { podcastId: due.id }), null);
    // Stale again: claimed again.
    await db.update(podcasts).set({ lastEpisodesSyncedAt: sql`now() - interval '7 hours'` }).where(eq(podcasts.id, due.id));
    assert.deepEqual(await refreshEpisodeCatalog(db, { podcastId: due.id }), { synced: 1 });
  } finally {
    restore();
  }
  assert.equal(await refreshEpisodeCatalog(db, { podcastId: randomUUID() }), null);
  const noFeed = await show();
  assert.equal(await refreshEpisodeCatalog(db, { podcastId: noFeed.id }), null);
});

test("a dead feed's claim holds: the next visit does not fetch it again", async () => {
  const db = await getDemoDb();
  const pod = await show({ feedUrl: "https://feed.test/dead-claim" });
  let fetches = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (async () => {
    fetches++;
    return new Response("nope", { status: 500 });
  }) as typeof fetch;
  try {
    await assert.rejects(refreshEpisodeCatalog(db, { podcastId: pod.id }), /Feed fetch failed: 500/);
    assert.equal(await refreshEpisodeCatalog(db, { podcastId: pod.id }), null);
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(fetches, 1);
});

/** Sets `episode_catalog_sync_mode` (null deletes the row) for the duration of `run`, then restores it. */
async function withCatalogSyncMode(value: string | null, run: () => Promise<void>) {
  const db = await getDemoDb();
  const where = eq(appConfigs.key, EPISODE_CATALOG_SYNC_MODE_KEY);
  const [before] = await db.select({ value: appConfigs.value }).from(appConfigs).where(where);
  await db.delete(appConfigs).where(where);
  if (value !== null) await db.insert(appConfigs).values({ key: EPISODE_CATALOG_SYNC_MODE_KEY, value });
  try {
    await run();
  } finally {
    await db.delete(appConfigs).where(where);
    if (before) await db.insert(appConfigs).values({ key: EPISODE_CATALOG_SYNC_MODE_KEY, value: before.value });
  }
}

test("the catalog sync switch off: a refresh claims nothing, fetches nothing and writes nothing", async () => {
  const db = await getDemoDb();
  const pod = await show({ feedUrl: "https://feed.test/paused" });
  const stale = await show({ feedUrl: "https://feed.test/paused-stale" });
  await db.update(podcasts).set({ lastEpisodesSyncedAt: sql`now() - interval '7 hours'` }).where(eq(podcasts.id, stale.id));
  const [{ at: staleAt }] = await db.select({ at: podcasts.lastEpisodesSyncedAt }).from(podcasts).where(eq(podcasts.id, stale.id));
  let fetches = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (async () => {
    fetches++;
    return new Response(RSS([{ guid: "p1", title: "One" }]));
  }) as typeof fetch;
  try {
    for (const mode of ["off", "OFF", "paused"]) {
      await withCatalogSyncMode(mode, async () => {
        assert.equal(await refreshEpisodeCatalog(db, { podcastId: pod.id }), null, mode);
        assert.equal(await refreshEpisodeCatalog(db, { podcastId: stale.id }), null, mode);
      });
    }
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(fetches, 0);
  const rows = await db.select({ id: podcasts.id, at: podcasts.lastEpisodesSyncedAt }).from(podcasts).where(inArray(podcasts.id, [pod.id, stale.id]));
  assert.equal(rows.find((r) => r.id === pod.id)?.at, null, "never-synced show not claimed");
  assert.equal(rows.find((r) => r.id === stale.id)?.at, staleAt, "stale show not claimed");
  assert.equal((await db.select().from(episodes).where(inArray(episodes.podcastId, [pod.id, stale.id]))).length, 0);
});

test("the catalog sync switch on, or no row: a due show syncs as before", async () => {
  const db = await getDemoDb();
  for (const mode of ["on", " On ", null]) {
    const pod = await show({ feedUrl: `https://feed.test/live-${mode ?? "missing"}` });
    await withCatalogSyncMode(mode, async () => {
      const restore = stubFeed(RSS([{ guid: "l1", title: "One" }]));
      try {
        assert.deepEqual(await refreshEpisodeCatalog(db, { podcastId: pod.id }), { synced: 1 }, String(mode));
        assert.equal(await refreshEpisodeCatalog(db, { podcastId: pod.id }), null, "claimed: not due again");
      } finally {
        restore();
      }
    });
    const [{ at }] = await db.select({ at: podcasts.lastEpisodesSyncedAt }).from(podcasts).where(eq(podcasts.id, pod.id));
    assert.ok(at);
  }
});

test("the catalog sync switch gates the episode page's sync on a miss too", async () => {
  const db = await getDemoDb();
  const pod = await show({ feedUrl: "https://feed.test/miss" });
  const target = { id: pod.id, feed_url: "https://feed.test/miss" };
  let fetches = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (async () => {
    fetches++;
    return new Response(RSS([{ guid: "m1", title: "One" }]));
  }) as typeof fetch;
  try {
    await withCatalogSyncMode("off", async () => {
      assert.equal(await syncEpisodeCatalogOnMiss(db, target), null);
    });
    assert.equal(fetches, 0, "paused: no fetch");
    assert.equal((await db.select().from(episodes).where(eq(episodes.podcastId, pod.id))).length, 0);
    await withCatalogSyncMode("on", async () => {
      assert.deepEqual(await syncEpisodeCatalogOnMiss(db, target), { synced: 1 });
    });
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(fetches, 1);
});

test("a re-sync of an unchanged feed rewrites no episode row", async () => {
  const db = await getDemoDb();
  const pod = await show({ feedUrl: "https://feed.test/unchanged" });
  const restore = stubFeed(RSS([{ guid: "u1", title: "One" }, { guid: "u2", title: "Two" }]));
  const versions = async () =>
    ((await db.execute(sql`select guid, xmin::text as v from episodes where podcast_id = ${pod.id} order by guid`)) as unknown as { rows: { guid: string; v: string }[] }).rows;
  try {
    await syncPodcastEpisodes(db, { id: pod.id, feed_url: "https://feed.test/unchanged" });
    const before = await versions();
    assert.equal(before.length, 2);
    await syncPodcastEpisodes(db, { id: pod.id, feed_url: "https://feed.test/unchanged" });
    assert.deepEqual(await versions(), before);
  } finally {
    restore();
  }
});

test("the episode list: dated newest first then undated, paged, flagged with a breakdown; else the live feed", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const a = await episode(pod.id, { datePublished: "2024-03-01T00:00:00Z" });
  const b = await episode(pod.id, { datePublished: "2024-02-01T00:00:00Z" });
  const u = await episode(pod.id);
  await db.insert(episodeTakeaways).values({ episodeId: b.id, text: "t" });
  const p1 = await listRssEpisodes(db, { podcastId: pod.id, page: 1, limit: 2 });
  assert.deepEqual(p1.episodes.map((e) => [e.id, e.has_breakdown]), [[a.id, false], [b.id, true]]);
  assert.deepEqual(p1.pagination, { page: 1, limit: 2, total_count: 3, total_pages: 2, has_more: true });
  const p2 = await listRssEpisodes(db, { podcastId: pod.id, page: 2, limit: 2 });
  assert.deepEqual(p2.episodes.map((e) => e.id), [u.id]);
  assert.equal(p2.pagination.has_more, false);
  assert.deepEqual((await listRssEpisodes(db, { podcastId: pod.id, page: 9, limit: 2 })).episodes, []);

  await db.update(episodes).set({ transcriptStatus: "ready" }).where(and(eq(episodes.podcastId, pod.id)));
  assert.deepEqual((await listProcessedEpisodes(db, { podcastId: pod.id, limit: 6 })).map((e) => e.id), [b.id]);

  const unsynced = await show({ feedUrl: "https://feed.test/live" });
  const restore = stubFeed(RSS([{ guid: "l1", title: "Live one" }, { guid: "l2", title: "Live two" }]));
  try {
    const live = await listRssEpisodes(db, { podcastId: unsynced.id, page: 1, limit: 1 });
    assert.equal(live.episodes[0].title, "Live one");
    assert.equal(live.pagination.total_count, 2);
  } finally {
    restore();
  }
  const empty = await show();
  assert.deepEqual((await listRssEpisodes(db, { podcastId: empty.id, page: 1, limit: 5 })).pagination.total_count, 0);
  await assert.rejects(listRssEpisodes(db, { podcastId: randomUUID(), page: 1, limit: 5 }), isCode("podcast_not_found"));
});

test("the watched-shows sweep: the shows tracked for video, stalest first, and one dead feed never stops the batch", async () => {
  const db = await getDemoDb();
  const fresh = await show({ feedUrl: "https://feed.test/w1", lastEpisodesSyncedAt: new Date().toISOString() });
  const never = await show({ feedUrl: "https://feed.test/w2" });
  const notVideo = await show({ feedUrl: "https://feed.test/w3", episodeWatch: true });
  const track = (podcastId: string, resolveVideo: boolean) =>
    db.insert(podcastTracking).values({ podcastId, tier: "standard", reason: "video", resolveVideo, feedUrl: "https://feed.test/x", pollIntervalS: 21600 });
  await track(fresh.id, true);
  await track(never.id, true);
  await track(notVideo.id, false);
  const watched = await listVideoWatchShows(db, { limit: 50 });
  const ids = watched.map((w) => w.id);
  assert.ok(ids.indexOf(never.id) < ids.indexOf(fresh.id), "never synced comes first");
  assert.ok(!ids.includes(notVideo.id), "the watch list is podcast_tracking.resolve_video, not podcasts.episode_watch");
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => (String(url).endsWith("w1") ? new Response("x", { status: 500 }) : new Response(RSS([{ guid: "w", title: "W" }])))) as typeof fetch;
  try {
    const batch = await syncPodcastCatalogs(db, { shows: watched.filter((w) => w.id === fresh.id || w.id === never.id) });
    assert.equal(batch.synced, 1);
    assert.equal(batch.episodes, 1);
    assert.deepEqual(batch.failures.map((f) => f.podcast_id), [fresh.id]);
  } finally {
    globalThis.fetch = real;
  }
});

// ─── Featured episodes, sitemap ─────────────────────────────────────────────

test("featured: the admin's picks newest first, else the newest episode; the edit read carries each pick's breakdown", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const newest = await episode(pod.id, { datePublished: "2024-05-01T00:00:00Z" });
  assert.deepEqual((await listFeaturedEpisodes(db, { podcastId: pod.id })).map((e) => [e.id, e.is_featured_on_pod]), [[newest.id, false]]);
  assert.deepEqual(await getFeaturedEpisodesForEdit(db, { podcastId: pod.id }), { episodes: [] });
  const pick = await episode(pod.id, { datePublished: "2024-01-01T00:00:00Z", isFeaturedOnPod: true, aiSummary: "Sum" });
  await db.insert(episodeTakeaways).values({ episodeId: pick.id, text: "T", tags: ["a"], startMs: 5 });
  await db.insert(episodeClaims).values({ episodeId: pick.id, claim: "C", verdict: "verified", explanation: "E", model: "" });
  assert.deepEqual((await listFeaturedEpisodes(db, { podcastId: pod.id })).map((e) => e.id), [pick.id]);
  const [edit] = (await getFeaturedEpisodesForEdit(db, { podcastId: pod.id })).episodes;
  assert.equal(edit.id, pick.id);
  assert.equal(edit.has_breakdown, true);
  assert.equal(edit.ai_summary, "Sum");
  assert.deepEqual(edit.takeaways, [{ text: "T", tags: ["a"], start_ms: 5 }]);
  assert.equal(edit.claims[0].model, "admin");
});

test("the sitemap lists episodes with their show's slug, ties on the publish time broken by id", async () => {
  const db = await getDemoDb();
  const pod = await show();
  const future = "2099-01-01T00:00:00Z";
  const tied = [await episode(pod.id, { datePublished: future }), await episode(pod.id, { datePublished: future }), await episode(pod.id, { datePublished: future })];
  const rows = await listSitemapEpisodes(db);
  assert.deepEqual(rows.filter((r) => r.podcastSlug === pod.slug).map((r) => r.episodeSlug), [...tied].sort((a, b) => (a.id < b.id ? -1 : 1)).map((e) => e.slug));
  const demo = rows.find((r) => r.episodeSlug === demoEpisode.slug);
  assert.ok(demo, "the demo episode is listed");
  assert.ok(demo!.podcastSlug);
  assert.ok(rows.length <= 1000);
});

test("follow-ups: none for a show without nominees", async () => {
  const { listEpisodeFollowUps } = await import("@/services/episodes");
  const pod = await show();
  assert.deepEqual(await listEpisodeFollowUps(await getDemoDb(), { podcastId: pod.id, campaignGuestProfileId: null }), []);
  const demoFollowUps = await listEpisodeFollowUps(await getDemoDb(), { podcastId: demoEpisode.podcast_id as string, campaignGuestProfileId: demoEpisode.campaign_guest_profile_id as string });
  assert.ok(demoFollowUps.length <= 3);
  assert.ok(demoFollowUps.every((f) => f.profileSlug && f.name));
});

// ─── The partner API ────────────────────────────────────────────────────────

/** A show in the video watch set (`podcast_tracking.resolve_video`); no catalog feed, so a miss never fetches one. */
async function watched(over: Partial<typeof podcastTracking.$inferInsert> = {}) {
  const db = await getDemoDb();
  const pod = await show();
  await db.insert(podcastTracking).values({ podcastId: pod.id, tier: "standard", reason: "video", resolveVideo: true, feedUrl: "https://feed.test/w", pollIntervalS: 21600, ...over });
  return pod;
}

test("partner: discover the watched shows' resolved episodes, poll one, submit with the cap", async () => {
  const db = await partnerTables();
  const pod = await watched();
  const resolved = await episode(pod.id, { datePublished: new Date().toISOString(), youtubeUrl: "https://youtu.be/x" });
  const unresolved = await episode(pod.id, { datePublished: new Date().toISOString() });
  const latest = await listLatestEpisodes(db, { limit: 200, includeUnresolved: false });
  assert.ok(latest.episodes.some((e) => e.id === resolved.id));
  assert.ok(!latest.episodes.some((e) => e.id === unresolved.id));
  assert.ok((await listLatestEpisodes(db, { limit: 200, includeUnresolved: true })).episodes.some((e) => e.id === unresolved.id));

  const poll = await getPartnerEpisode(db, { episodeId: resolved.id, transcriptPage: 0 });
  assert.equal(poll.status, "not_started");
  assert.equal(poll.transcript, null);
  assert.equal(poll.episode.podcast.slug, pod.slug);
  await assert.rejects(getPartnerEpisode(db, { episodeId: randomUUID(), transcriptPage: 0 }), isCode("episode_not_found"));

  const [token] = await db
    .insert(partnerApiTokens)
    .values({ name: "T", tokenPrefix: "t", tokenHash: hashPartnerToken(tag()), createdBy: "test", dailyRequestCap: 1 })
    .returning({ id: partnerApiTokens.id, daily_request_cap: partnerApiTokens.dailyRequestCap });
  const first = await queueEpisodeProcessing(db, { token, podcast: { slug: pod.slug }, episode: { guid: `<![CDATA[${resolved.guid}]]>` } });
  assert.deepEqual(first, { episode_id: resolved.id, status: "queued", poll_url: `/api/v2/partner/episodes/${resolved.id}`, outcome: "queued" });
  assert.deepEqual(await jobsOf(resolved.id), [{ jobType: "transcript", status: "queued", priority: 80, payload: FULL }]);
  assert.equal((await queueEpisodeProcessing(db, { token, podcast: { id: pod.id }, episode: { id: resolved.id } })).outcome, "in_flight");
  await assert.rejects(queueEpisodeProcessing(db, { token, podcast: { id: pod.id }, episode: { id: unresolved.id } }), isCode("daily_cap_exceeded"));
  assert.equal((await db.select().from(partnerApiRequests).where(eq(partnerApiRequests.tokenId, token.id))).length, 1, "only fresh work is metered");
  await assert.rejects(queueEpisodeProcessing(db, { token, podcast: { slug: "nope-" + tag() }, episode: { id: resolved.id } }), isCode("podcast_not_found"));
  await assert.rejects(queueEpisodeProcessing(db, { token, podcast: { feed_url: "ftp://x" }, episode: { id: resolved.id } }), isCode("invalid_feed_url"));
  await assert.rejects(queueEpisodeProcessing(db, { token, podcast: { id: pod.id }, episode: { slug: "missing" } }), isCode("episode_not_found"));
});

test("partner: only the watch set is discovered; a tracked show without resolve_video, or an untracked one, never appears", async () => {
  const db = await partnerTables();
  const off = await watched({ resolveVideo: false });
  const untracked = await show({ episodeWatch: true });
  const now = new Date().toISOString();
  const hidden = [await episode(off.id, { datePublished: now, youtubeUrl: "https://youtu.be/off" }), await episode(untracked.id, { datePublished: now, youtubeUrl: "https://youtu.be/u" })];
  const ids = (await listLatestEpisodes(db, { limit: 200, includeUnresolved: true })).episodes.map((e) => e.id);
  assert.ok(hidden.every((h) => !ids.includes(h.id)));
});

test("partner: a live sweep chain is fresh work, upgraded to full and metered; a full chain stays in flight and free", async () => {
  const db = await partnerTables();
  const pod = await watched();
  const swept = await episode(pod.id);
  await liveJob(swept.id, "transcript", 100, SWEEP);
  const [token] = await db
    .insert(partnerApiTokens)
    .values({ name: "S", tokenPrefix: "s", tokenHash: hashPartnerToken(tag()), createdBy: "test", dailyRequestCap: 5 })
    .returning({ id: partnerApiTokens.id, daily_request_cap: partnerApiTokens.dailyRequestCap });
  const receipt = await queueEpisodeProcessing(db, { token, podcast: { id: pod.id }, episode: { id: swept.id } });
  assert.deepEqual([receipt.status, receipt.outcome], ["queued", "queued"]);
  assert.deepEqual(await jobsOf(swept.id), [{ jobType: "transcript", status: "queued", priority: 100, payload: FULL }]);
  const metered = async () => (await db.select().from(partnerApiRequests).where(eq(partnerApiRequests.tokenId, token.id))).length;
  assert.equal(await metered(), 1);
  assert.equal((await queueEpisodeProcessing(db, { token, podcast: { id: pod.id }, episode: { id: swept.id } })).outcome, "in_flight");
  assert.equal(await metered(), 1, "the upgraded chain is in flight now: not metered again");
});
