import { and, eq, inArray, sql } from "drizzle-orm";
import { backgroundJobs } from "@/db/schema";
import { getDb } from "../../db";
import { errorMessage } from "../../errorMessage";

export type JobStatus = "queued" | "running" | "succeeded" | "failed";

/** A `background_jobs` row as `GET /jobs/:id` (and every job route) returns it: snake_case, ISO timestamps. */
export interface BackgroundJob {
  id: string;
  type: string;
  status: JobStatus;
  dedupe_key: string;
  payload: Record<string, unknown>;
  result: unknown | null;
  error: string | null;
  stats: unknown | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

type Row = typeof backgroundJobs.$inferSelect;

const ACTIVE: JobStatus[] = ["queued", "running"];

// PostgREST answered ISO-8601; the driver answers Postgres's own text. Callers poll these rows, so
// the shape stays what it was.
const iso = (value: string | null): string | null => (value === null ? null : new Date(value).toISOString());

function toJob(row: Row): BackgroundJob {
  return {
    id: row.id,
    type: row.type,
    status: row.status as JobStatus,
    dedupe_key: row.dedupeKey,
    payload: (row.payload ?? {}) as Record<string, unknown>,
    result: row.result ?? null,
    error: row.error ?? null,
    stats: row.stats ?? null,
    created_at: iso(row.createdAt) as string,
    started_at: iso(row.startedAt),
    finished_at: iso(row.finishedAt),
  };
}

const pgCode = (error: unknown): string | undefined => {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

// Returns an existing ACTIVE job for (type, dedupe_key), or null.
export async function findActiveJob(type: string, dedupeKey: string): Promise<BackgroundJob | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(backgroundJobs)
    .where(and(eq(backgroundJobs.type, type), eq(backgroundJobs.dedupeKey, dedupeKey), inArray(backgroundJobs.status, ACTIVE)))
    .limit(1);
  return row ? toJob(row) : null;
}

// Inserts a queued job. On unique-violation (race), returns the existing active job.
export async function enqueueJob(
  type: string,
  dedupeKey: string,
  payload: Record<string, unknown>,
): Promise<{ job: BackgroundJob; deduped: boolean }> {
  const existing = await findActiveJob(type, dedupeKey);
  if (existing) return { job: existing, deduped: true };

  const db = await getDb();
  try {
    const [row] = await db.insert(backgroundJobs).values({ type, dedupeKey, status: "queued", payload }).returning();
    return { job: toJob(row), deduped: false };
  } catch (error) {
    // 23505 = unique_violation on idx_background_jobs_active_dedupe: a concurrent insert won the race.
    if (pgCode(error) === "23505") {
      const raced = await findActiveJob(type, dedupeKey);
      if (raced) return { job: raced, deduped: true };
    }
    throw new Error(`background_jobs insert failed: ${errorMessage(error)}`);
  }
}

// A status write is the ONLY thing that advances a job toward a terminal state,
// so a transient DB blip on one of these is what strands a job (and, until the
// next boot reaper, its dedup slot). We retry a few times with linear backoff
// before giving up, so a brief blip self-heals and the polling client never hangs.
const STATUS_WRITE_ATTEMPTS = 3;
const STATUS_WRITE_BACKOFF_MS = 100;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function runStatusWrite(label: string, id: string, set: Partial<typeof backgroundJobs.$inferInsert>): Promise<void> {
  let lastErr = "unknown error";
  for (let attempt = 1; attempt <= STATUS_WRITE_ATTEMPTS; attempt++) {
    try {
      const db = await getDb();
      await db.update(backgroundJobs).set(set).where(eq(backgroundJobs.id, id));
      return;
    } catch (e) {
      lastErr = errorMessage(e);
    }
    if (attempt < STATUS_WRITE_ATTEMPTS) await sleep(STATUS_WRITE_BACKOFF_MS * attempt);
  }
  throw new Error(`background_jobs ${label} failed after ${STATUS_WRITE_ATTEMPTS} attempts: ${lastErr}`);
}

const now = () => new Date().toISOString();

export async function markRunning(id: string): Promise<void> {
  await runStatusWrite("markRunning", id, { status: "running", startedAt: now() });
}

export async function markSucceeded(id: string, result: unknown, stats: unknown): Promise<void> {
  await runStatusWrite("markSucceeded", id, { status: "succeeded", result: result ?? null, stats: stats ?? null, finishedAt: now() });
}

export async function markFailed(id: string, message: string, result?: unknown): Promise<void> {
  await runStatusWrite("markFailed", id, { status: "failed", error: message, result: result ?? null, finishedAt: now() });
}

// Fail every job still sitting in a non-terminal state ('queued' | 'running').
// The in-memory queue is the only thing that advances a job, and it starts empty
// on every process boot — so any row left active by a prior crash/redeploy is an
// ORPHAN that can never finish. Worse: the partial-unique active index
// (idx_background_jobs_active_dedupe) makes each orphan a permanent dedup magnet,
// so the next identical request dedups onto it and its client polls forever.
// Reaping on boot clears the dedup slot AND turns a hung poll into a real failure.
//
// NOTE: correct only for the single-instance droplet deployment (see deploy.md).
// With multiple workers this would fail another instance's in-flight jobs; revisit
// (scope by an instance/heartbeat column) if ops-runner is ever horizontally scaled.
export async function reapOrphanedJobs(): Promise<number> {
  const db = await getDb();
  const reaped = await db
    .update(backgroundJobs)
    .set({
      status: "failed",
      error: "orphaned by worker restart (in-memory queue lost; job never ran to completion)",
      finishedAt: sql`now()`,
    })
    .where(inArray(backgroundJobs.status, ACTIVE))
    .returning({ id: backgroundJobs.id });
  return reaped.length;
}

export async function getJob(id: string): Promise<BackgroundJob | null> {
  const db = await getDb();
  const [row] = await db.select().from(backgroundJobs).where(eq(backgroundJobs.id, id)).limit(1);
  return row ? toJob(row) : null;
}
