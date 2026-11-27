// services/podcastIndex's tracked shows, heartbeat and gate reads against real SQL (demo mode's
// PGlite). `npm run test:pglite`. The claim tests park every other tracked row first, so rows from
// earlier tests never win a claim.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, notInArray, sql } from "drizzle-orm";
import type { PgInsertValue } from "drizzle-orm/pg-core";
import { getDemoDb } from "@/db/demo";
import { episodeJobs, episodes, nominationSignatures, podcastTracking, podcasts, profiles } from "@/db/schema";
import {
  applyRealtimeSet,
  claimFeedChecks,
  confirmWebsubSubscription,
  countSweepBreakdownJobs,
  countVotersByPodcast,
  getHeartbeat,
  listDetectedEpisodes,
  listPodcastFeeds,
  listWebsubSubscriptions,
  recordFeedCheck,
  recordHeartbeat,
} from "@/services/podcastIndex";

let seq = 0;
const tag = () => `pi-t-${process.pid}-${++seq}`;

async function trackedShow(over: Partial<PgInsertValue<typeof podcastTracking>> = {}, show: Partial<typeof podcasts.$inferInsert> = {}) {
  const db = await getDemoDb();
  const slug = tag();
  const [pod] = await db.insert(podcasts).values({ name: `Show ${slug}`, slug, feedUrl: `https://feed.test/${slug}`, ...show }).returning({ id: podcasts.id });
  await db.insert(podcastTracking).values({ podcastId: pod.id, tier: "realtime", reason: "nominations", feedUrl: `https://feed.test/${slug}`, pollIntervalS: 180, ...over });
  return pod.id;
}

const ago = (seconds: number) => sql`now() - make_interval(secs => ${seconds})`;
const ahead = (seconds: number) => sql`now() + make_interval(secs => ${seconds})`;

/** Nothing else is due while a claim test runs. */
async function parkOthers(keep: string[]) {
  const db = await getDemoDb();
  await db.update(podcastTracking).set({ nextCheckAt: ahead(3600) }).where(notInArray(podcastTracking.podcastId, keep));
}

async function trackingOf(podcastId: string) {
  const db = await getDemoDb();
  const [row] = await db.select().from(podcastTracking).where(eq(podcastTracking.podcastId, podcastId));
  return row;
}

test("the claim takes due feeds oldest first, up to the limit, and leases them", async () => {
  const db = await getDemoDb();
  const older = await trackedShow({ nextCheckAt: ago(600) });
  const newer = await trackedShow({ nextCheckAt: ago(60) });
  const third = await trackedShow({ nextCheckAt: ago(30) });
  await parkOthers([older, newer, third]);
  const claimed = await claimFeedChecks(db, { limit: 2, leaseSeconds: 120 });
  assert.deepEqual(claimed.map((r) => r.podcast_id), [older, newer]);
  assert.equal(claimed[0].tier, "realtime");
  assert.equal(claimed[0].poll_interval_s, 180);
  const lease = Date.parse((await trackingOf(older)).leaseUntil!);
  assert.ok(Math.abs(lease - (Date.now() + 120_000)) < 10_000, "leased for 120 s");
  // A leased row is not claimed again; the next due one is.
  assert.deepEqual((await claimFeedChecks(db, { limit: 5, leaseSeconds: 120 })).map((r) => r.podcast_id), [third]);
  assert.deepEqual(await claimFeedChecks(db, { limit: 5, leaseSeconds: 120 }), []);
  assert.deepEqual(await claimFeedChecks(db, { limit: 0, leaseSeconds: 120 }), []);
});

test("never a paused row or one not yet due; an expired lease is claimed again", async () => {
  const db = await getDemoDb();
  const paused = await trackedShow({ tier: "paused", nextCheckAt: ago(600) });
  const later = await trackedShow({ nextCheckAt: ahead(600) });
  const expired = await trackedShow({ nextCheckAt: ago(600), leaseUntil: ago(1) });
  const held = await trackedShow({ nextCheckAt: ago(600), leaseUntil: ahead(60) });
  await parkOthers([paused, later, expired, held]);
  assert.deepEqual((await claimFeedChecks(db, { limit: 10, leaseSeconds: 120 })).map((r) => r.podcast_id), [expired]);
});

test("a check's result is written back; what the patch leaves out stays", async () => {
  const db = await getDemoDb();
  const pod = await trackedShow({ etag: "\"old\"", websubHub: "https://hub.test/", leaseUntil: ahead(60) });
  await recordFeedCheck(db, {
    podcastId: pod,
    patch: { last_checked_at: "2026-10-21T10:00:00.000Z", lease_until: null, last_status: 304, last_error: null, consecutive_failures: 0, next_check_at: "2026-10-21T10:03:00.000Z" },
  });
  const a = await trackingOf(pod);
  assert.equal(a.leaseUntil, null);
  assert.equal(a.lastStatus, 304);
  assert.equal(Date.parse(a.nextCheckAt), Date.parse("2026-10-21T10:03:00.000Z"));
  assert.equal(a.etag, "\"old\"", "a 304 keeps the etag");
  assert.equal(a.websubHub, "https://hub.test/");
  await recordFeedCheck(db, { podcastId: pod, patch: { last_checked_at: "2026-10-21T10:05:00.000Z", etag: "\"new\"", feed_url: "https://moved.test/x", host_family: "art19", poll_interval_s: 60, consecutive_failures: 2, last_error: "timeout" } });
  const b = await trackingOf(pod);
  assert.deepEqual([b.etag, b.feedUrl, b.hostFamily, b.pollIntervalS, b.consecutiveFailures, b.lastError], ["\"new\"", "https://moved.test/x", "art19", 60, 2, "timeout"]);
});

test("WebSub: the renewal lists unpaused shows with a hub; a verification matches the topic and records the lease", async () => {
  const db = await getDemoDb();
  const hubbed = await trackedShow({ websubHub: "https://hub.test/", websubTopic: "https://feed.test/topic" });
  const pausedHub = await trackedShow({ tier: "paused", websubHub: "https://hub.test/", websubTopic: "https://feed.test/p" });
  const noHub = await trackedShow();
  const listed = (await listWebsubSubscriptions(db)).map((r) => r.podcast_id);
  assert.ok(listed.includes(hubbed));
  assert.ok(!listed.includes(pausedHub) && !listed.includes(noHub));

  assert.equal(await confirmWebsubSubscription(db, { podcastId: hubbed, topic: "https://other.test/", leaseUntil: "2026-11-01T00:00:00.000Z" }), false);
  assert.equal((await trackingOf(hubbed)).websubLeaseUntil, null, "another topic records nothing");
  assert.equal(await confirmWebsubSubscription(db, { podcastId: hubbed, topic: "https://feed.test/topic", leaseUntil: null }), true);
  assert.equal((await trackingOf(hubbed)).websubLeaseUntil, null, "no lease granted, none recorded");
  assert.equal(await confirmWebsubSubscription(db, { podcastId: hubbed, topic: "https://feed.test/topic", leaseUntil: "2026-11-01T00:00:00.000Z" }), true);
  assert.equal(Date.parse((await trackingOf(hubbed)).websubLeaseUntil!), Date.parse("2026-11-01T00:00:00.000Z"));
  assert.equal(await confirmWebsubSubscription(db, { podcastId: noHub, topic: "https://feed.test/topic", leaseUntil: null }), false);
});

test("the realtime set: upserted and transcribed, the rest demoted except a pinned manual show", async () => {
  const db = await getDemoDb();
  const stays = await trackedShow({ tier: "standard", reason: "video", transcribe: false, nextCheckAt: ahead(9999) });
  const dropped = await trackedShow({ tier: "realtime", reason: "chart", transcribe: true });
  const pinned = await trackedShow({ tier: "realtime", reason: "manual", transcribe: true });
  const slug = tag();
  const [fresh] = await db.insert(podcasts).values({ name: `Show ${slug}`, slug }).returning({ id: podcasts.id });
  const r = await applyRealtimeSet(db, {
    shows: [
      { podcastId: stays, rank: 1, reason: "nominations", feedUrl: "https://feed.test/a", hostFamily: "megaphone", pollIntervalS: 180 },
      { podcastId: fresh.id, rank: 2, reason: "chart", feedUrl: "https://feed.test/b", hostFamily: "other", pollIntervalS: 300 },
    ],
    standardPollIntervalS: 21600,
  });
  assert.equal(r.written, 2);
  assert.ok(r.demoted >= 1);
  const s = await trackingOf(stays);
  assert.deepEqual([s.tier, s.transcribe, s.rank, s.reason, s.pollIntervalS, s.hostFamily], ["realtime", true, 1, "nominations", 180, "megaphone"]);
  assert.ok(Date.parse(s.nextCheckAt) <= Date.now() + 1000, "due now");
  assert.equal((await trackingOf(fresh.id)).tier, "realtime");
  const d = await trackingOf(dropped);
  assert.deepEqual([d.tier, d.transcribe, d.pollIntervalS], ["standard", false, 21600]);
  assert.equal((await trackingOf(pinned)).tier, "realtime");
});

test("the selection reads: shows by Apple id or id, and distinct voters (a profile, or an email) since a day", async () => {
  const db = await getDemoDb();
  const itunes = 900_000_000 + (process.pid % 1000) * 100 + ++seq;
  const a = await trackedShow({}, { itunesId: itunes });
  const b = await trackedShow();
  const feeds = await listPodcastFeeds(db, { itunesIds: [itunes], podcastIds: [b] });
  assert.deepEqual(feeds.map((f) => f.podcast_id).sort(), [a, b].sort());
  assert.equal(feeds.find((f) => f.podcast_id === a)?.itunes_id, itunes);
  assert.deepEqual(await listPodcastFeeds(db, {}), []);

  const slug = tag();
  const [nominee] = await db.insert(profiles).values({ slug, email: `${slug}@test.invalid`, firstName: "Nom", lastName: "Inee" }).returning({ id: profiles.id });
  const [fan] = await db.insert(profiles).values({ slug: `${slug}-f`, email: `${slug}-f@test.invalid`, firstName: "Fan", lastName: "One" }).returning({ id: profiles.id });
  const sign = (over: Partial<typeof nominationSignatures.$inferInsert>) =>
    db.insert(nominationSignatures).values({ podcastId: a, nomineeProfileId: nominee.id, xHandle: null, email: "x@test.invalid", firstName: "F", lastName: "L", ...over } as typeof nominationSignatures.$inferInsert);
  await sign({ signerId: fan.id, email: "fan@test.invalid" });
  await sign({ email: " Anon@Test.invalid " });
  await sign({ email: "anon@test.invalid" });
  await sign({ email: "old@test.invalid", createdAt: "2020-01-01T00:00:00Z" });
  const counts = await countVotersByPodcast(db, { since: "2026-01-01T00:00:00Z" });
  assert.equal(counts.find((c) => c.podcast_id === a)?.voters, 2, "one profile and one email (case and spaces folded); the 2020 vote is out of the window");
});

test("the heartbeat: one row per service, its last beat", async () => {
  const db = await getDemoDb();
  const service = tag();
  assert.deepEqual(await getHeartbeat(db, { service }), { beatAt: null });
  await recordHeartbeat(db, { service, info: { pid: 1 } });
  const first = (await getHeartbeat(db, { service })).beatAt;
  assert.ok(first);
  await recordHeartbeat(db, { service });
  assert.ok((await getHeartbeat(db, { service })).beatAt);
});

test("the gate reads: detected episodes per tier or transcribed shows, and realtime breakdown jobs", async () => {
  const db = await getDemoDb();
  const realtime = await trackedShow({ tier: "realtime", transcribe: true });
  const standard = await trackedShow({ tier: "standard", transcribe: false });
  const paused = await trackedShow({ tier: "paused", transcribe: true });
  const ep = async (podcastId: string, firstSeenAt: string | null) => {
    const [row] = await db.insert(episodes).values({ podcastId, guid: tag(), slug: tag(), title: "E", firstSeenAt, datePublished: "2099-01-01T00:00:00Z" }).returning({ id: episodes.id });
    return row.id;
  };
  // A window no other test writes into.
  const since = "2099-01-01T00:00:00Z";
  const r1 = await ep(realtime, "2099-01-01T00:05:00Z");
  await ep(realtime, null);
  await ep(realtime, "2098-12-31T00:00:00Z");
  await ep(standard, "2099-01-01T00:05:00Z");
  await ep(paused, "2099-01-01T00:05:00Z");
  assert.equal((await listDetectedEpisodes(db, { since })).length, 3);
  const realtimeRows = await listDetectedEpisodes(db, { since, tier: "realtime" });
  assert.deepEqual(realtimeRows.map((r) => [Date.parse(r.first_seen_at!), r.transcribed_at]), [[Date.parse("2099-01-01T00:05:00Z"), null]]);
  assert.equal((await listDetectedEpisodes(db, { since, transcribing: true })).length, 1, "paused and untranscribed shows are out");

  const before = await countSweepBreakdownJobs(db, { since: "2026-01-01T00:00:00Z" });
  await db.insert(episodeJobs).values({ episodeId: r1, jobType: "breakdown", payload: { lane: "realtime", mode: "full" } });
  assert.equal(await countSweepBreakdownJobs(db, { since: "2026-01-01T00:00:00Z" }), before + 1);
});
