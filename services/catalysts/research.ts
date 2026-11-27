import { and, count, eq, gt, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationCatalystResearch as research, nominationCatalysts as nc, nominationSignatures as ns, profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { isUniqueViolation } from "./db";
import { isDemoMode } from "@/mocks/demo/flags";
import { resolvePerson } from "@/services/profiles";
import {
  CATALYST_MIN_TAGGABLE,
  CATALYST_RESEARCH_DAILY_CAP,
  CATALYST_RESEARCH_RETRY_EMPTY_DAYS,
  CATALYST_RESEARCH_RETRY_FAILED_HOURS,
  CATALYST_RESEARCH_STALE_RUNNING_MINUTES,
  type CatalystResearchTriggerStatus,
} from "@/constants/catalystResearch";

/**
 * ON-DEMAND CATALYST RESEARCH, app side (docs/features/nominations-discovery/architecture-catalyst-research.md):
 * the cheap checks and the claim that decide whether anything is spent. The research itself runs in
 * ops-runner; the caller submits it (its `effects`) only when this answers `claimed`.
 *
 * The claim is the retired `claim_catalyst_research` RPC in one transaction: a global advisory lock
 * keeps the daily cap exact (two claims could otherwise both read 49 and both start), then one
 * research row per nomination is taken, or re-taken once its retry clock has run.
 */

const HOUR_MS = 3_600_000;
const LOCK = sql`select pg_advisory_xact_lock(hashtext('claim_catalyst_research'))`;

type ResearchRow = { status: string; found: number; startedAt: string; finishedAt: string | null };

/** May a nomination's research row be taken again, at `now`? */
export function reclaimable(row: ResearchRow, now: Date): boolean {
  const ago = (ms: number) => now.getTime() - ms;
  const ended = new Date(row.finishedAt ?? row.startedAt).getTime();
  switch (row.status) {
    case "running":
      return new Date(row.startedAt).getTime() < ago(CATALYST_RESEARCH_STALE_RUNNING_MINUTES * 60_000);
    case "failed":
    case "skipped":
      return ended < ago(CATALYST_RESEARCH_RETRY_FAILED_HOURS * HOUR_MS);
    case "done":
      return row.found === 0 && ended < ago(CATALYST_RESEARCH_RETRY_EMPTY_DAYS * 24 * HOUR_MS);
    default:
      return false;
  }
}

/**
 * "A fan reached the share step: research catalysts if this nomination needs them." `nominee` is the
 * guest's profile slug (or id). A nomination nobody voted for is `nomination_not_found`; one with `CATALYST_MIN_TAGGABLE` taggable catalysts is
 * `ready`; otherwise the claim answers `claimed`, `running`, `done`, `cooldown` or `capped`.
 */
export async function requestCatalystResearch(
  db: Db,
  { podcastId, nominee, now = new Date() }: { podcastId: string; nominee: string; now?: Date },
): Promise<{ status: CatalystResearchTriggerStatus; nomineeProfileId: string }> {
  const person = await resolvePerson(db, nominee);
  if (!person) throw new AppError("nomination_not_found");
  const input = { podcastId, nomineeProfileId: person.id };
  const pair = and(eq(ns.podcastId, input.podcastId), eq(ns.nomineeProfileId, input.nomineeProfileId));
  const [voted] = await db.select({ id: ns.id }).from(ns).where(pair).limit(1);
  if (!voted) throw new AppError("nomination_not_found");
  // Research spends money and ops-runner is out of demo scope: demo mode never claims a run.
  if (isDemoMode()) return { status: "done", nomineeProfileId: person.id };

  const [taggable] = await db
    .select({ n: count() })
    .from(nc)
    .innerJoin(profiles, eq(profiles.id, nc.catalystProfileId))
    .where(and(eq(nc.podcastId, input.podcastId), eq(nc.nomineeProfileId, input.nomineeProfileId), isNotNull(profiles.xHandle)));
  if ((taggable?.n ?? 0) >= CATALYST_MIN_TAGGABLE) return { status: "ready", nomineeProfileId: person.id };

  const status = await db.transaction(async (txn) => {
    const tx = txn as unknown as Db;
    await tx.execute(LOCK);
    const subject = and(eq(research.podcastId, input.podcastId), eq(research.nomineeProfileId, input.nomineeProfileId));
    const [row] = await tx.select({ status: research.status, found: research.found, startedAt: research.startedAt, finishedAt: research.finishedAt }).from(research).where(subject).limit(1);
    if (row && !reclaimable(row, now)) return row.status === "running" ? "running" : row.status === "done" ? "done" : "cooldown";

    const [started] = await tx
      .select({ n: count() })
      .from(research)
      .where(gt(research.startedAt, new Date(now.getTime() - 24 * HOUR_MS).toISOString()));
    if ((started?.n ?? 0) >= CATALYST_RESEARCH_DAILY_CAP) return "capped";

    const at = now.toISOString();
    await tx
      .insert(research)
      .values({ podcastId: input.podcastId, nomineeProfileId: input.nomineeProfileId, status: "running", startedAt: at })
      .onConflictDoUpdate({
        target: [research.podcastId, research.nomineeProfileId],
        set: { status: "running", startedAt: at, finishedAt: null, found: 0, rejected: 0, rejections: [], searches: null, error: null },
      });
    return "claimed";
  });
  return { status: status as CatalystResearchTriggerStatus, nomineeProfileId: person.id };
}

/** A nomination's catalyst row as the research run (ops-runner's `catalyst-research` job) reads it. */
export interface ResearchCatalystRow {
  id: string;
  name: string;
  descriptor: string | null;
  social_url: string | null;
  social_links: { platform?: string | null; url?: string | null }[] | null;
  display_order: number | null;
  image_url: string | null;
  catalyst_profile_id: string | null;
  /** The linked profile's X handle, when linked. */
  linked_x_handle: string | null;
}

/** Every catalyst row of the pair, with the linked profile's handle (what makes a catalyst taggable). */
export async function listResearchCatalysts(db: Db, { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId: string }): Promise<ResearchCatalystRow[]> {
  const rows = await db
    .select({
      id: nc.id,
      name: nc.name,
      descriptor: nc.descriptor,
      social_url: nc.socialUrl,
      social_links: nc.socialLinks,
      display_order: nc.displayOrder,
      image_url: nc.imageUrl,
      catalyst_profile_id: nc.catalystProfileId,
      linked_x_handle: profiles.xHandle,
    })
    .from(nc)
    .leftJoin(profiles, eq(profiles.id, nc.catalystProfileId))
    .where(and(eq(nc.podcastId, podcastId), eq(nc.nomineeProfileId, nomineeProfileId)));
  return rows.map((r) => ({ ...r, social_links: Array.isArray(r.social_links) ? (r.social_links as ResearchCatalystRow["social_links"]) : null }));
}

/**
 * Link a catalyst row to the person it names (and take their photo when the row has none). False when
 * that person is already a catalyst of the nomination (the pair-and-profile unique index).
 */
export async function linkCatalystProfile(db: Db, input: { catalystId: string; profileId: string; imageUrl: string | null }): Promise<boolean> {
  try {
    await db
      .update(nc)
      .set({ catalystProfileId: input.profileId, ...(input.imageUrl ? { imageUrl: sql`coalesce(${nc.imageUrl}, ${input.imageUrl})` } : {}) })
      .where(eq(nc.id, input.catalystId));
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}

/** What a research run found, written on the pair's research row (the claim's row). */
export interface ResearchOutcome {
  status: string;
  found: number;
  rejected: unknown[];
  searches: number | null;
  error?: string;
}

/** Closes the pair's research run with its outcome. */
export async function finishCatalystResearch(db: Db, input: { podcastId: string; nomineeProfileId: string; outcome: ResearchOutcome }): Promise<void> {
  const { outcome } = input;
  await db
    .update(research)
    .set({
      status: outcome.status,
      found: outcome.found,
      rejected: outcome.rejected.length,
      rejections: outcome.rejected,
      searches: outcome.searches,
      error: outcome.error ?? null,
      finishedAt: new Date().toISOString(),
    })
    .where(and(eq(research.podcastId, input.podcastId), eq(research.nomineeProfileId, input.nomineeProfileId)));
}
