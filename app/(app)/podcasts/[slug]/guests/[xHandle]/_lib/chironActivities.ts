import { mapActivityToV3Activity } from "@/lib/podcast/v3Mappers";
import type { V3Activity } from "@/lib/podcast/v3Types";
import type { PodcastActivity } from "@/lib/activity/types";
import type { GlobalActivity } from "@/lib/activity/types";

/**
 * The activity rows the Pages route builds for the ticker (`chironActivities`)
 * and for the Live Activity modal (`boostActivities` / `pledgeActivities`),
 * as pure functions over the loaders' rows. Same mapping, same order:
 * votes/topics/questions, then pledges, then boosts (appended, never
 * prepended — see the original's note on layout shift).
 */

export interface PledgeActivityRow {
  pledge_id: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
  total_amount_cents: number | string | null;
  nominee_name?: string | null;
}

export interface BoostRow {
  id: string;
  amount_cents: number;
  paid_at: string | null;
  display_name: string | null;
  avatar_url: string | null;
}

export function buildChironActivities({
  activity,
  pledgeActivity,
  boosts,
  guestName,
}: {
  activity: PodcastActivity[];
  pledgeActivity: PledgeActivityRow[];
  boosts: BoostRow[];
  guestName: string;
}): V3Activity[] {
  const mapped = mapActivityToV3Activity(
    activity.filter((a) => a.type === "vote" || a.type === "topic" || a.type === "question"),
  );
  const boostRows: V3Activity[] = boosts.map((b) => ({
    id: `boost-${b.id}`,
    type: "pledge",
    boosted: true,
    actor: { name: b.display_name || "Supporter", handle: "", avatar: b.avatar_url ?? "" },
    target: guestName,
    createdAt: b.paid_at ?? new Date().toISOString(),
    boostAmountCents: b.amount_cents,
  }));
  const pledgeRows: V3Activity[] = pledgeActivity.map((p) => ({
    id: `pledge-${p.pledge_id}`,
    type: "pledge",
    actor: { name: p.display_name || "A backer", handle: "", avatar: p.avatar_url ?? "" },
    target: guestName,
    createdAt: p.created_at,
    pledgeAmountCents: Number(p.total_amount_cents) || 0,
  }));
  return [...mapped, ...pledgeRows, ...boostRows];
}

interface DialogRowContext {
  guestName: string;
  /** The Pages route's `formattedXHandle` (handle, else the nominee cache key). */
  targetHandle: string | null;
  podcastName: string | null;
  podcastSlug: string | null;
}

/** Boost rows injected into the Live Activity modal. */
export function buildBoostDialogRows(boosts: BoostRow[], ctx: DialogRowContext): GlobalActivity[] {
  return boosts.map((b) => ({
    id: `boost-${b.id}`,
    type: "pledge",
    boosted: true,
    actor: { name: b.display_name || "Supporter", image_url: b.avatar_url ?? null, x_handle: null },
    target: ctx.guestName,
    target_handle: ctx.targetHandle,
    podcast_name: ctx.podcastName,
    podcast_slug: ctx.podcastSlug,
    detail: null,
    created_at: b.paid_at ?? new Date().toISOString(),
    boost_amount_cents: b.amount_cents,
  }));
}

/** Real pledge rows for the Live Activity modal (`boosted` absent = gold "pledged"). */
export function buildPledgeDialogRows(pledgeActivity: PledgeActivityRow[], ctx: DialogRowContext): GlobalActivity[] {
  return pledgeActivity.map((p) => ({
    id: `pledge-${p.pledge_id}`,
    type: "pledge",
    actor: { name: p.display_name || "A backer", image_url: p.avatar_url ?? null, x_handle: null },
    target: p.nominee_name ?? null,
    target_handle: ctx.targetHandle,
    podcast_name: ctx.podcastName,
    podcast_slug: ctx.podcastSlug,
    detail: null,
    created_at: p.created_at,
    pledge_amount_cents: Number(p.total_amount_cents) || 0,
  }));
}
