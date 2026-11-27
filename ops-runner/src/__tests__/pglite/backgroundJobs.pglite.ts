// ops-runner's own table, `background_jobs`, against real SQL: DEMO_MODE makes `getDb()` the app's
// PGlite database (Postgres in WebAssembly, built from the generated schema), so these run the
// queries the droplet runs, minus the network. node:test, not jest (PGlite needs real dynamic import).
process.env.DEMO_MODE = "1";
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { backgroundJobs } from "@/db/schema";
import { getDb } from "../../db";
import { enqueueJob, findActiveJob, getJob, markFailed, markRunning, markSucceeded, reapOrphanedJobs } from "../../services/jobs/backgroundJobs";

const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

test("enqueue: a new job is queued; the same (type, dedupe key) while active dedupes onto it", async () => {
  const first = await enqueueJob("pglite-test", "k1", { a: 1 });
  assert.equal(first.deduped, false);
  assert.equal(first.job.status, "queued");
  assert.deepEqual(first.job.payload, { a: 1 });
  assert.match(first.job.created_at, ISO);
  assert.equal(first.job.started_at, null);

  const again = await enqueueJob("pglite-test", "k1", { a: 2 });
  assert.equal(again.deduped, true);
  assert.equal(again.job.id, first.job.id);
  assert.equal((await findActiveJob("pglite-test", "k1"))?.id, first.job.id);
});

test("status writes: running, then succeeded with result and stats; a finished job no longer dedupes", async () => {
  const { job } = await enqueueJob("pglite-test", "k2", {});
  await markRunning(job.id);
  const running = await getJob(job.id);
  assert.equal(running?.status, "running");
  assert.match(running?.started_at ?? "", ISO);

  await markSucceeded(job.id, { ok: true }, { ms: 5 });
  const done = await getJob(job.id);
  assert.equal(done?.status, "succeeded");
  assert.deepEqual(done?.result, { ok: true });
  assert.deepEqual(done?.stats, { ms: 5 });
  assert.match(done?.finished_at ?? "", ISO);

  const next = await enqueueJob("pglite-test", "k2", {});
  assert.equal(next.deduped, false);
  assert.notEqual(next.job.id, job.id);
});

test("markFailed keeps the error and an optional partial result", async () => {
  const { job } = await enqueueJob("pglite-test", "k3", {});
  await markFailed(job.id, "boom", { partial: 1 });
  const failed = await getJob(job.id);
  assert.equal(failed?.status, "failed");
  assert.equal(failed?.error, "boom");
  assert.deepEqual(failed?.result, { partial: 1 });
});

test("reapOrphanedJobs fails every queued or running job and counts them; finished ones are untouched", async () => {
  const db = await getDb();
  await db.update(backgroundJobs).set({ status: "failed" }).where(eq(backgroundJobs.status, "queued"));
  await db.update(backgroundJobs).set({ status: "failed" }).where(eq(backgroundJobs.status, "running"));
  const a = (await enqueueJob("pglite-reap", "a", {})).job;
  const b = (await enqueueJob("pglite-reap", "b", {})).job;
  await markRunning(b.id);
  const c = (await enqueueJob("pglite-reap", "c", {})).job;
  await markSucceeded(c.id, null, null);

  assert.equal(await reapOrphanedJobs(), 2);
  assert.equal((await getJob(a.id))?.status, "failed");
  assert.match((await getJob(b.id))?.error ?? "", /orphaned by worker restart/);
  assert.equal((await getJob(c.id))?.status, "succeeded");
  assert.equal(await reapOrphanedJobs(), 0);
});

test("getJob: an unknown id is null", async () => {
  assert.equal(await getJob("00000000-0000-4000-8000-000000000000"), null);
});
