// services/podcastIndex's episode_jobs queue and spend ledger against real SQL (demo mode's
// PGlite). `npm run test:pglite`. The claim tests run in one podcast of their own and park every
// other queued job first, so the demo rows never win a claim.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { episodeJobs, episodes, nominationSignatures, podcasts, profiles } from "@/db/schema";
import {
  claimEpisodeJob,
  completeEpisodeJob,
  countSpendOnDay,
  failEpisodeJob,
  postponeEpisodeJob,
  queueIndexJob,
  readEpisodeJobPayload,
  reapStuckEpisodeJobs,
  recordSpend,
  retryEpisodeJob,
  spentOnDayUsd,
  topNomineeIds,
  utcDay,
} from "@/services/podcastIndex";

let seq = 0;
const tag = () => `pi-q-${process.pid}-${++seq}`;

async function episodesOfNewShow(n: number) {
  const db = await getDemoDb();
  const slug = tag();
  const [show] = await db.insert(podcasts).values({ name: `Show ${slug}`, slug }).returning({ id: podcasts.id });
  const rows = await db
    .insert(episodes)
    .values(Array.from({ length: n }, (_, i) => ({ podcastId: show.id, guid: `g-${slug}-${i}`, slug: `${slug}-${i}`, title: `E${i}` })))
    .returning({ id: episodes.id });
  return rows.map((r) => r.id);
}

/** Nothing else is due while a claim test runs: other queued jobs move an hour out. */
async function parkOtherJobs(keep: string[]) {
  const db = await getDemoDb();
  await db
    .update(episodeJobs)
    .set({ availableAt: sql`now() + interval '1 hour'` })
    .where(and(eq(episodeJobs.status, "queued"), notInArray(episodeJobs.episodeId, keep)));
}

test("the claim takes the highest priority due job and marks it running with an attempt spent", async () => {
  const db = await getDemoDb();
  const [low, high] = await episodesOfNewShow(2);
  await parkOtherJobs([low, high]);
  await queueIndexJob(db, { episodeId: low, jobType: "transcript", priority: 10, payload: { lane: "backfill", mode: "transcript_only" } });
  await queueIndexJob(db, { episodeId: high, jobType: "transcript", priority: 100, payload: { lane: "realtime", mode: "full" } });

  const first = await claimEpisodeJob(db, { types: ["transcript"] });
  assert.equal(first?.episode_id, high);
  assert.equal(first?.attempts, 1);
  assert.deepEqual(first?.payload, { lane: "realtime", mode: "full" });
  const [row] = await db.select({ status: episodeJobs.status }).from(episodeJobs).where(eq(episodeJobs.id, first!.id));
  assert.equal(row.status, "running");

  const second = await claimEpisodeJob(db, { types: ["transcript"] });
  assert.equal(second?.episode_id, low, "a running job is not claimed again; the next due one is");
  assert.equal(await claimEpisodeJob(db, { types: ["transcript"] }), null);
});

test("a job whose available_at is in the future, or of another type, is not claimed", async () => {
  const db = await getDemoDb();
  const [later, other] = await episodesOfNewShow(2);
  await parkOtherJobs([later, other]);
  await queueIndexJob(db, { episodeId: later, jobType: "transcript", priority: 100, payload: null });
  await db.update(episodeJobs).set({ availableAt: sql`now() + interval '1 hour'` }).where(eq(episodeJobs.episodeId, later));
  await queueIndexJob(db, { episodeId: other, jobType: "breakdown", priority: 100, payload: null });
  assert.equal(await claimEpisodeJob(db, { types: ["transcript", "speakers"] }), null);
  assert.equal(await claimEpisodeJob(db, { types: [] }), null);
});

test("a second live job of the same type is already_live, never a duplicate", async () => {
  const db = await getDemoDb();
  const [ep] = await episodesOfNewShow(1);
  assert.equal(await queueIndexJob(db, { episodeId: ep, jobType: "speakers", priority: 50, payload: null }), "queued");
  assert.equal(await queueIndexJob(db, { episodeId: ep, jobType: "speakers", priority: 90, payload: null }), "already_live");
  const rows = await db.select({ id: episodeJobs.id }).from(episodeJobs).where(and(eq(episodeJobs.episodeId, ep), eq(episodeJobs.jobType, "speakers")));
  assert.equal(rows.length, 1);
});

test("settling: complete, fail, retry with backoff, and postpone that refunds the attempt", async () => {
  const db = await getDemoDb();
  const [a, b, c, d] = await episodesOfNewShow(4);
  await parkOtherJobs([a, b, c, d]);
  for (const ep of [a, b, c, d]) await queueIndexJob(db, { episodeId: ep, jobType: "transcript", priority: 50, payload: null });
  const claimed = [];
  for (let i = 0; i < 4; i++) claimed.push((await claimEpisodeJob(db, { types: ["transcript"] }))!);
  const byEpisode = new Map(claimed.map((j) => [j.episode_id, j]));

  await completeEpisodeJob(db, { jobId: byEpisode.get(a)!.id });
  await failEpisodeJob(db, { jobId: byEpisode.get(b)!.id, error: "vendor_failed" });
  const at = new Date(Date.now() + 120_000);
  await retryEpisodeJob(db, { jobId: byEpisode.get(c)!.id, error: "download_failed", at });
  await postponeEpisodeJob(db, { jobId: byEpisode.get(d)!.id, at, reason: "budget_exhausted" });

  const rows = await db
    .select({ ep: episodeJobs.episodeId, status: episodeJobs.status, attempts: episodeJobs.attempts, error: episodeJobs.error, finished: episodeJobs.finishedAt, started: episodeJobs.startedAt, availableAt: episodeJobs.availableAt })
    .from(episodeJobs)
    .where(inArray(episodeJobs.episodeId, [a, b, c, d]));
  const get = (ep: string) => rows.find((r) => r.ep === ep)!;
  assert.equal(get(a).status, "done");
  assert.ok(get(a).finished);
  assert.equal(get(a).error, null);
  assert.deepEqual([get(b).status, get(b).error], ["failed", "vendor_failed"]);
  assert.deepEqual([get(c).status, get(c).attempts, get(c).started], ["queued", 1, null]);
  assert.equal(new Date(get(c).availableAt).getTime(), at.getTime());
  assert.deepEqual([get(d).status, get(d).attempts, get(d).error], ["queued", 0, "budget_exhausted"]);
});

test("reap puts back only stuck running jobs of the given types", async () => {
  const db = await getDemoDb();
  const [stuck, fresh, otherType] = await episodesOfNewShow(3);
  await queueIndexJob(db, { episodeId: stuck, jobType: "transcript", priority: 50, payload: null });
  await queueIndexJob(db, { episodeId: fresh, jobType: "transcript", priority: 50, payload: null });
  await queueIndexJob(db, { episodeId: otherType, jobType: "breakdown", priority: 50, payload: null });
  await db.update(episodeJobs).set({ status: "running", startedAt: sql`now() - interval '2 hours'` }).where(inArray(episodeJobs.episodeId, [stuck, otherType]));
  await db.update(episodeJobs).set({ status: "running", startedAt: sql`now()` }).where(eq(episodeJobs.episodeId, fresh));

  // Other suites may leave stuck transcript jobs; count only this test's.
  await reapStuckEpisodeJobs(db, { types: ["transcript"], olderThanMinutes: 45 });
  const rows = await db.select({ ep: episodeJobs.episodeId, status: episodeJobs.status }).from(episodeJobs).where(inArray(episodeJobs.episodeId, [stuck, fresh, otherType]));
  const status = (ep: string) => rows.find((r) => r.ep === ep)!.status;
  assert.equal(status(stuck), "queued");
  assert.equal(status(fresh), "running");
  assert.equal(status(otherType), "running");
});

test("the payload is read fresh, so a mid-run upgrade to full is seen", async () => {
  const db = await getDemoDb();
  const [ep] = await episodesOfNewShow(1);
  await queueIndexJob(db, { episodeId: ep, jobType: "transcript", priority: 10, payload: { lane: "backfill", mode: "transcript_only" } });
  const [job] = await db.select({ id: episodeJobs.id }).from(episodeJobs).where(eq(episodeJobs.episodeId, ep));
  await db.update(episodeJobs).set({ payload: { lane: "backfill", mode: "full" } }).where(eq(episodeJobs.id, job.id));
  assert.deepEqual(await readEpisodeJobPayload(db, { jobId: job.id }), { lane: "backfill", mode: "full" });
});

test("spend is summed per lane and UTC day, and counted per operation and unit", async () => {
  const db = await getDemoDb();
  const at = new Date("2031-03-04T23:59:00Z");
  const nextDay = new Date("2031-03-05T00:01:00Z");
  const row = { vendor: "deepgram", operation: "transcribe" as const, units: 600, unit: "audio_seconds" as const, episode_id: null };
  await recordSpend(db, { row: { ...row, lane: "realtime", cost_usd: 0.05 }, at });
  await recordSpend(db, { row: { ...row, lane: "realtime", cost_usd: 0.05 }, at });
  await recordSpend(db, { row: { ...row, lane: "backfill", cost_usd: 1 }, at });
  await recordSpend(db, { row: { ...row, lane: "realtime", cost_usd: 7 }, at: nextDay });
  await recordSpend(db, { row: { lane: "realtime", vendor: "web", operation: "identify", units: 1, unit: "searches", cost_usd: 0.03, episode_id: null }, at });
  await recordSpend(db, { row: { lane: "realtime", vendor: "claude", operation: "identify", units: 900, unit: "tokens", cost_usd: 0.01, episode_id: null }, at });

  assert.equal(utcDay(at), "2031-03-04");
  assert.equal(Math.round((await spentOnDayUsd(db, { lane: "realtime", at })) * 10000), 1400, "0.05 + 0.05 + 0.03 + 0.01");
  assert.equal(await spentOnDayUsd(db, { lane: "backfill", at }), 1);
  assert.equal(await spentOnDayUsd(db, { lane: "on_demand", at }), 0);
  assert.equal(await countSpendOnDay(db, { lane: "realtime", operation: "identify", at }), 2);
  assert.equal(await countSpendOnDay(db, { lane: "realtime", operation: "identify", unit: "searches", at }), 1);
  assert.equal(await countSpendOnDay(db, { lane: "realtime", operation: "transcribe", at: nextDay }), 1);
});

test("a show's top nominees are its most-voted people over its recent signatures", async () => {
  const db = await getDemoDb();
  const slug = tag();
  const [show] = await db.insert(podcasts).values({ name: `Show ${slug}`, slug }).returning({ id: podcasts.id });
  const people = await db
    .insert(profiles)
    .values(["a", "b", "c"].map((k) => ({ slug: `${slug}-${k}`, email: `${slug}-${k}@test.invalid`, firstName: k })))
    .returning({ id: profiles.id });
  const [a, b, c] = people.map((p) => p.id);
  const sign = (nominee: string, n: number) =>
    Array.from({ length: n }, (_, i) => ({
      podcastId: show.id,
      nomineeProfileId: nominee,
      firstName: "Fan",
      lastName: String(i),
      email: `${slug}-${nominee.slice(0, 6)}-${i}@test.invalid`,
      inviteCode: `${nominee.slice(0, 4)}${i}`.slice(0, 10),
    }));
  await db.insert(nominationSignatures).values([...sign(b, 3), ...sign(a, 1), ...sign(c, 2)]);
  assert.deepEqual(await topNomineeIds(db, { podcastId: show.id }), [b, c, a]);
});
