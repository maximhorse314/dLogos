import { and, asc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { episodeSpeakers, episodes, podcasts, speakerIdentifyQueue } from "@/db/schema";
import type { JobLane, NameSource } from "@/schemas/podcast-index";
import type { IdentifyGroupRow, IdentifyItem, IdentifyOutcome, IdentifyRequest, IdentifyRowUpdate, IdentifyState, IdentifyStatus } from "./speakerTypes";

/**
 * THE IDENTIFICATION QUEUE (`speaker_identify_queue`): one web search per show and folded name for
 * a real guest we have no profile for, worked by ops-runner's identify loop. Every write to an
 * `episode_speakers` row waiting on it is guarded by `locked = false`: an admin's decision is never
 * overwritten by a late identification.
 */

const LANE_ORDER = sql`case ${speakerIdentifyQueue.lane} when 'realtime' then 0 when 'on_demand' then 1 else 2 end`;
const key = (item: { podcast_id: string; name_norm: string }) =>
  and(eq(speakerIdentifyQueue.podcastId, item.podcast_id), eq(speakerIdentifyQueue.nameNorm, item.name_norm));

const pgCode = (error: unknown): string | undefined => {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

/** Where identification stands for each name on this show. */
export async function listIdentifyStates(db: Db, { podcastId }: { podcastId: string }): Promise<IdentifyState[]> {
  const rows = await db
    .select({
      name_norm: speakerIdentifyQueue.nameNorm,
      status: speakerIdentifyQueue.status,
      outcome: speakerIdentifyQueue.outcome,
      profile_id: speakerIdentifyQueue.profileId,
      identity: speakerIdentifyQueue.identity,
    })
    .from(speakerIdentifyQueue)
    .where(eq(speakerIdentifyQueue.podcastId, podcastId));
  return rows.map((r) => ({ ...r, status: r.status as IdentifyStatus, outcome: r.outcome as IdentifyOutcome | null }));
}

/**
 * Queues names for identification on a lane. A name already in the queue keeps its row (it is never
 * searched twice), except one whose last identification failed: the planner asked again, so it goes
 * back to the queue with its attempts reset.
 */
export async function queueIdentifications(db: Db, { requests, lane }: { requests: IdentifyRequest[]; lane: JobLane }): Promise<void> {
  if (requests.length === 0) return;
  await db.transaction(async (tx) => {
    await tx
      .insert(speakerIdentifyQueue)
      .values(
        requests.map((r) => ({
          podcastId: r.podcast_id,
          nameNorm: r.name_norm,
          name: r.name,
          descriptor: r.descriptor,
          episodeId: r.episode_id,
          lane,
        })),
      )
      .onConflictDoNothing({ target: [speakerIdentifyQueue.podcastId, speakerIdentifyQueue.nameNorm] });
    for (const podcastId of Array.from(new Set(requests.map((r) => r.podcast_id)))) {
      await tx
        .update(speakerIdentifyQueue)
        .set({ status: "queued", attempts: 0, availableAt: sql`now()`, startedAt: null, outcome: null, error: null, lane, updatedAt: sql`now()` })
        .where(
          and(
            eq(speakerIdentifyQueue.podcastId, podcastId),
            eq(speakerIdentifyQueue.status, "failed"),
            inArray(speakerIdentifyQueue.nameNorm, requests.filter((r) => r.podcast_id === podcastId).map((r) => r.name_norm)),
          ),
        );
    }
  });
}

/**
 * The next available identification (realtime, then on-demand, then backfill, then by when it became
 * available), marked running with an attempt spent; null when none is due. `FOR UPDATE SKIP LOCKED`
 * in one transaction, so two loops never take the same name.
 */
export async function claimSpeakerIdentification(db: Db): Promise<IdentifyItem | null> {
  return db.transaction(async (tx) => {
    const [next] = await tx
      .select({ podcastId: speakerIdentifyQueue.podcastId, nameNorm: speakerIdentifyQueue.nameNorm })
      .from(speakerIdentifyQueue)
      .where(and(eq(speakerIdentifyQueue.status, "queued"), lte(speakerIdentifyQueue.availableAt, sql`now()`)))
      .orderBy(LANE_ORDER, asc(speakerIdentifyQueue.availableAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!next) return null;
    const [row] = await tx
      .update(speakerIdentifyQueue)
      .set({ status: "running", attempts: sql`${speakerIdentifyQueue.attempts} + 1`, startedAt: sql`now()`, updatedAt: sql`now()` })
      .where(and(eq(speakerIdentifyQueue.podcastId, next.podcastId), eq(speakerIdentifyQueue.nameNorm, next.nameNorm)))
      .returning({
        podcast_id: speakerIdentifyQueue.podcastId,
        name_norm: speakerIdentifyQueue.nameNorm,
        name: speakerIdentifyQueue.name,
        descriptor: speakerIdentifyQueue.descriptor,
        episode_id: speakerIdentifyQueue.episodeId,
        lane: speakerIdentifyQueue.lane,
        attempts: speakerIdentifyQueue.attempts,
      });
    return row ? { ...row, lane: row.lane as JobLane } : null;
  });
}

/** The identification is over: what it found, and the profile it linked. */
export async function finishIdentification(
  db: Db,
  { item, outcome, profileId, identity }: { item: IdentifyItem; outcome: IdentifyOutcome; profileId: string | null; identity: unknown },
): Promise<void> {
  await db
    .update(speakerIdentifyQueue)
    .set({ status: "done", outcome, profileId, identity: identity ?? null, error: null, updatedAt: sql`now()` })
    .where(key(item));
}

/** Back to the queue at `at`, the attempt spent. */
export async function retryIdentification(db: Db, { item, error, at }: { item: IdentifyItem; error: string; at: Date }): Promise<void> {
  await db
    .update(speakerIdentifyQueue)
    .set({ status: "queued", error, startedAt: null, availableAt: at.toISOString(), updatedAt: sql`now()` })
    .where(key(item));
}

/** Back to the queue at `at` without spending the attempt (creation off, the day's cap reached). */
export async function postponeIdentification(db: Db, { item, at, reason }: { item: IdentifyItem; at: Date; reason: string }): Promise<void> {
  await db
    .update(speakerIdentifyQueue)
    .set({
      status: "queued",
      attempts: sql`greatest(${speakerIdentifyQueue.attempts} - 1, 0)`,
      startedAt: null,
      availableAt: at.toISOString(),
      error: reason,
      updatedAt: sql`now()`,
    })
    .where(key(item));
}

/** Out of attempts: the queue row fails, and the rows waiting on it go back to unmatched for review. */
export async function failIdentification(db: Db, { item, error }: { item: IdentifyItem; error: string }): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(speakerIdentifyQueue).set({ status: "failed", error, updatedAt: sql`now()` }).where(key(item));
    await tx
      .update(episodeSpeakers)
      .set({ resolution: "unmatched", updatedAt: sql`now()` })
      .where(
        and(
          eq(episodeSpeakers.podcastId, item.podcast_id),
          eq(episodeSpeakers.nameNorm, item.name_norm),
          eq(episodeSpeakers.resolution, "identifying"),
          eq(episodeSpeakers.locked, false),
        ),
      );
  });
}

/** Running identifications started before the cutoff go back to the queue (a killed process). Returns how many. */
export async function reapStuckIdentifications(db: Db, { olderThanMinutes }: { olderThanMinutes: number }): Promise<number> {
  const rows = await db
    .update(speakerIdentifyQueue)
    .set({ status: "queued", startedAt: null })
    .where(and(eq(speakerIdentifyQueue.status, "running"), lt(speakerIdentifyQueue.startedAt, sql`now() - make_interval(mins => ${olderThanMinutes})`)))
    .returning({ nameNorm: speakerIdentifyQueue.nameNorm });
  return rows.length;
}

/** The show's name and the episode's title, for the pick prompt; empty strings when gone. */
export async function getIdentifyContext(db: Db, { item }: { item: IdentifyItem }): Promise<{ showName: string; episodeTitle: string }> {
  const [show, episode] = await Promise.all([
    db.select({ name: podcasts.name }).from(podcasts).where(eq(podcasts.id, item.podcast_id)).limit(1),
    item.episode_id ? db.select({ title: episodes.title }).from(episodes).where(eq(episodes.id, item.episode_id)).limit(1) : Promise.resolve([]),
  ]);
  return { showName: show[0]?.name ?? "", episodeTitle: episode[0]?.title ?? "" };
}

/** The unlocked rows of this show's name waiting on its identification. */
export async function listIdentifyGroupRows(db: Db, { podcastId, nameNorm }: { podcastId: string; nameNorm: string }): Promise<IdentifyGroupRow[]> {
  const rows = await db
    .select({ id: episodeSpeakers.id, episode_id: episodeSpeakers.episodeId, name: episodeSpeakers.name, name_source: episodeSpeakers.nameSource, descriptor: episodeSpeakers.descriptor })
    .from(episodeSpeakers)
    .where(
      and(
        eq(episodeSpeakers.podcastId, podcastId),
        eq(episodeSpeakers.nameNorm, nameNorm),
        eq(episodeSpeakers.resolution, "identifying"),
        eq(episodeSpeakers.locked, false),
      ),
    );
  return rows.map((r) => ({ ...r, name_source: r.name_source as NameSource }));
}

/**
 * One waiting row's answer, unless an admin locked it meanwhile. `conflict` when that episode already
 * links the profile to another voice (one profile per episode): nothing changed.
 */
export async function updateIdentifiedRow(db: Db, { update }: { update: IdentifyRowUpdate }): Promise<"ok" | "conflict"> {
  try {
    await db
      .update(episodeSpeakers)
      .set({
        profileId: update.profile_id,
        resolution: update.resolution,
        resolutionMethod: update.resolution_method,
        confidence: update.confidence,
        identity: update.identity ?? null,
        updatedAt: sql`now()`,
      })
      .where(and(eq(episodeSpeakers.id, update.id), eq(episodeSpeakers.locked, false)));
    return "ok";
  } catch (error) {
    if (pgCode(error) === "23505") return "conflict";
    throw error;
  }
}

/**
 * An admin sends a show's name to identification (on-demand): its queue row is reset whatever it
 * held, and its unlocked rows under review wait on it. Returns how many rows now wait.
 */
export async function requeueForIdentification(
  db: Db,
  { podcastId, nameNorm, name, descriptor, episodeId }: { podcastId: string; nameNorm: string; name: string; descriptor: string | null; episodeId: string },
): Promise<number> {
  return db.transaction(async (tx) => {
    const reset = {
      name,
      descriptor,
      episodeId,
      lane: "on_demand",
      status: "queued",
      attempts: 0,
      availableAt: sql`now()`,
      startedAt: null,
      outcome: null,
      profileId: null,
      identity: null,
      error: null,
      updatedAt: sql`now()`,
    } as const;
    await tx
      .insert(speakerIdentifyQueue)
      .values({ podcastId, nameNorm, ...reset })
      .onConflictDoUpdate({ target: [speakerIdentifyQueue.podcastId, speakerIdentifyQueue.nameNorm], set: reset });
    const waiting = await tx
      .update(episodeSpeakers)
      .set({ resolution: "identifying", updatedAt: sql`now()` })
      .where(
        and(
          eq(episodeSpeakers.podcastId, podcastId),
          eq(episodeSpeakers.nameNorm, nameNorm),
          eq(episodeSpeakers.locked, false),
          inArray(episodeSpeakers.resolution, ["unmatched", "not_found", "ambiguous", "needs_review"]),
        ),
      )
      .returning({ id: episodeSpeakers.id });
    return waiting.length;
  });
}
