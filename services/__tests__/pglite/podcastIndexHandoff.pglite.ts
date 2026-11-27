import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql, type SQL } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { episodeJobs, episodes, podcasts } from "@/db/schema";
import { queueFullProcessing } from "@/services/episodes";
import { completeEpisodeJob, failEpisodeJob, postponeEpisodeJob } from "@/services/podcastIndex";

let seq = 0;
const SWEEP = { lane: "realtime", mode: "transcript_only" };
const FULL = { lane: "on_demand", mode: "full" };

async function setup(jobType: "transcript" | "speakers", payload: unknown = SWEEP) {
  const db = await getDemoDb();
  const slug = `handoff-${process.pid}-${++seq}`;
  const [show] = await db.insert(podcasts).values({ slug, name: slug }).returning();
  const [ep] = await db.insert(episodes).values({ podcastId: show.id, guid: slug, slug, title: slug, transcriptStatus: "ready" }).returning();
  const [job] = await db.insert(episodeJobs).values({ episodeId: ep.id, jobType, status: "running", attempts: 1, priority: 100, payload }).returning();
  return { db, ep, job };
}

async function jobs(episodeId: string) {
  const db = await getDemoDb();
  return db.select().from(episodeJobs).where(eq(episodeJobs.episodeId, episodeId));
}

test("Generate before transcript completion is carried into the speakers handoff", async () => {
  const { db, ep, job } = await setup("transcript");
  assert.equal(await queueFullProcessing(db, { episodeId: ep.id, transcriptReady: true }), "upgraded");
  await completeEpisodeJob(db, { jobId: job.id });
  const rows = await jobs(ep.id);
  assert.equal(rows.find((j) => j.id === job.id)?.status, "done");
  assert.deepEqual(rows.find((j) => j.jobType === "speakers")?.payload, FULL);
  assert.equal(rows.filter((j) => j.jobType === "breakdown").length, 0);
});

test("Generate after transcript completion upgrades its durable speakers successor", async () => {
  const { db, ep, job } = await setup("transcript");
  await completeEpisodeJob(db, { jobId: job.id });
  assert.equal(await queueFullProcessing(db, { episodeId: ep.id, transcriptReady: true }), "upgraded");
  const rows = await jobs(ep.id);
  assert.deepEqual(rows.find((j) => j.jobType === "speakers")?.payload, FULL);
  assert.equal(rows.filter((j) => j.jobType === "breakdown").length, 0);
});

test("Generate before speakers completion cannot be lost after the handler's last read", async () => {
  const { db, ep, job } = await setup("speakers");
  const snapshot = job.payload;
  assert.equal(await queueFullProcessing(db, { episodeId: ep.id, transcriptReady: true }), "upgraded");
  assert.deepEqual(snapshot, SWEEP);
  await completeEpisodeJob(db, { jobId: job.id });
  await completeEpisodeJob(db, { jobId: job.id });
  const rows = await jobs(ep.id);
  assert.equal(rows.find((j) => j.id === job.id)?.status, "done");
  assert.equal(rows.filter((j) => j.jobType === "breakdown").length, 1);
  assert.deepEqual(rows.find((j) => j.jobType === "breakdown")?.payload, FULL);
});

test("Generate after a sweep's speakers completion queues the missing breakdown", async () => {
  const { db, ep, job } = await setup("speakers");
  await completeEpisodeJob(db, { jobId: job.id });
  assert.equal((await jobs(ep.id)).length, 1);
  assert.equal(await queueFullProcessing(db, { episodeId: ep.id, transcriptReady: true }), "queued");
  assert.deepEqual((await jobs(ep.id)).find((j) => j.jobType === "breakdown")?.payload, FULL);
});

test("a final speakers failure still hands a full request on, once", async () => {
  const { db, ep, job } = await setup("speakers", FULL);
  await failEpisodeJob(db, { jobId: job.id, error: "naming failed" });
  await failEpisodeJob(db, { jobId: job.id, error: "naming failed" });
  const rows = await jobs(ep.id);
  assert.equal(rows.find((j) => j.id === job.id)?.status, "failed");
  assert.equal(rows.filter((j) => j.jobType === "breakdown").length, 1);
});

test("a transcript failure and a failed sweep speakers job never queue breakdown", async () => {
  for (const type of ["transcript", "speakers"] as const) {
    const { db, ep, job } = await setup(type, type === "transcript" ? FULL : SWEEP);
    await failEpisodeJob(db, { jobId: job.id, error: "failed" });
    assert.equal((await jobs(ep.id)).length, 1);
  }
});

test("a successor write failure rolls back completion and preserves the full request", async () => {
  const { db, ep, job } = await setup("speakers", FULL);
  const failing = new Proxy(db, {
    get(target, prop, receiver) {
      if (prop !== "transaction") return Reflect.get(target, prop, receiver);
      return (fn: (tx: typeof db) => Promise<void>) => target.transaction((tx) => fn(new Proxy(tx, {
        get(t, p, recv) {
          if (p === "insert") return () => { throw new Error("queue unavailable"); };
          return Reflect.get(t, p, recv);
        },
      }) as typeof db));
    },
  });
  await assert.rejects(completeEpisodeJob(failing, { jobId: job.id }), /queue unavailable/);
  const rows = await jobs(ep.id);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, "running");
  assert.deepEqual(rows[0].payload, FULL);
});

test("Generate promotes even an already-full postponed realtime job to on-demand now", async () => {
  const { db, ep, job } = await setup("transcript", { lane: "realtime", mode: "full" });
  await db.update(episodeJobs).set({ status: "queued", availableAt: sql`now() + interval '1 day'`, error: "budget_exhausted" }).where(eq(episodeJobs.id, job.id));
  assert.equal(await queueFullProcessing(db, { episodeId: ep.id, transcriptReady: true }), "upgraded");
  const [row] = await jobs(ep.id);
  assert.deepEqual(row.payload, FULL);
  assert.equal(row.priority, 100);
  assert.equal(row.error, null);
  assert.ok(Date.parse(row.availableAt) <= Date.now());
});

test("a stale lane postponement cannot delay a request promoted while the handler ran", async () => {
  const { db, ep, job } = await setup("transcript");
  await queueFullProcessing(db, { episodeId: ep.id, transcriptReady: true });
  await postponeEpisodeJob(db, { jobId: job.id, at: new Date(Date.now() + 86400000), reason: "lane_disabled", claimedLane: "realtime" });
  const [row] = await jobs(ep.id);
  assert.equal(row.status, "queued");
  assert.deepEqual(row.payload, FULL);
  assert.equal(row.error, null);
  assert.equal(row.attempts, 0);
  assert.ok(Date.parse(row.availableAt) <= Date.now());
});


test("a legacy speakers job without a payload hands on full processing", async () => {
  const { db, ep, job } = await setup("speakers", null);
  await completeEpisodeJob(db, { jobId: job.id });
  assert.deepEqual((await jobs(ep.id)).find((j) => j.jobType === "breakdown")?.payload, FULL);
});

test("a full transcript handoff promotes an existing sweep successor instead of losing the request", async () => {
  const { db, ep, job } = await setup("transcript", FULL);
  await db.insert(episodeJobs).values({ episodeId: ep.id, jobType: "speakers", priority: 10, payload: { lane: "backfill", mode: "transcript_only" }, availableAt: sql`now() + interval '1 day'`, error: "lane_disabled" });
  await completeEpisodeJob(db, { jobId: job.id });
  const rows = (await jobs(ep.id)).filter((j) => j.jobType === "speakers");
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].payload, FULL);
  assert.equal(rows[0].error, null);
  assert.ok(Date.parse(rows[0].availableAt) <= Date.now());
});


test("promotion clears a wait even when the handler postpones after the request reads a running row", async () => {
  const { db, ep, job } = await setup("transcript");
  let postponed = false;
  const racing = new Proxy(db, {
    get(target, prop, receiver) {
      if (prop !== "transaction") return Reflect.get(target, prop, receiver);
      return (fn: (tx: typeof db) => Promise<unknown>) => target.transaction((tx) => fn(new Proxy(tx, {
        get(t, p, recv) {
          if (p !== "update" || postponed) return Reflect.get(t, p, recv);
          return () => {
            const update = t.update(episodeJobs);
            return { set: (values: Parameters<typeof update.set>[0]) => ({ where: (where: SQL | undefined) => ({
              returning: async (fields: { id: typeof episodeJobs.id }) => {
                postponed = true;
                await postponeEpisodeJob(t, { jobId: job.id, at: new Date(Date.now() + 86400000), reason: "budget_exhausted", claimedLane: "realtime" });
                return update.set(values).where(where).returning(fields);
              },
            }) }) };
          };
        },
      }) as typeof db));
    },
  });
  assert.equal(await queueFullProcessing(racing, { episodeId: ep.id, transcriptReady: true }), "upgraded");
  assert.ok(postponed);
  const [row] = await jobs(ep.id);
  assert.equal(row.status, "queued");
  assert.deepEqual(row.payload, FULL);
  assert.equal(row.error, null);
  assert.ok(Date.parse(row.availableAt) <= Date.now());
});
