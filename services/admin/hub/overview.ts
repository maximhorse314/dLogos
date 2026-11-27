import { and, asc, count, countDistinct, desc, eq, gt, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationShares, nominationSignatures, podcasts, profiles } from "@/db/schema";
import { reportError } from "@/lib/errors";
import type { HubEntityRef } from "@/schemas/adminHub";
import { showPledgeSetting } from "@/lib/pledging/pledgeSwitch";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { readNominationPledging } from "@/services/pledges/switchReads";
import { managedPodcastId, requireHubRole, type HubActor } from "../actor";
import type { HubOverview, HubProfileView, HubStat } from "./types";

/**
 * The live half of the hub's momentum snapshot (the port of RPC `hub_overview_counts`): every count
 * reads `nomination_signatures` and `nomination_shares` and nothing else; profiles and podcasts are
 * joined only for the top guest / top show label. `hubCounts` is also the milestone view's source
 * for a rule's current figure, so the two can never disagree.
 *
 * THE RULE THIS FILE EXISTS TO KEEP: a field that was not measured stays `null`. `?? 0` on a missing
 * figure would turn "we did not measure this" into "this is zero", and the hub renders the second as
 * a fact about the page. `nextMilestone` and `lastPost` are null for the same reason.
 *
 * Stat ids and labels match the phase-1 fixtures exactly (components/admin/hub/data/fixtures/*),
 * because the sections were built against those ids.
 *
 * The pledge switches are the pledge engine's reads (`lib/pledging/pledgeSwitch.ts`,
 * `services/appConfig/pledgeGating.ts`), still on its client until the money PR converts them. Their
 * failure is part of the shape (`null` = unknown, never "off", `HubOverview`), so it is reported and
 * answered null instead of failing the snapshot.
 */

/** The page's figures; a kind measures only its own (the others are absent). */
export interface HubCounts {
  votes: number;
  votes7d: number;
  comments?: number;
  shares?: number;
  nominations?: number;
  shows?: number;
  top?: { name: string | null; votes: number } | null;
}

const WEEK = sql<string>`now() - interval '7 days'`;

async function countWhere(db: Db, where: SQL | undefined): Promise<number> {
  const [row] = await db.select({ n: count() }).from(nominationSignatures).where(where);
  return Number(row?.n ?? 0);
}

async function nominationCounts(db: Db, podcastId: string, profileId: string): Promise<HubCounts> {
  const pair = and(eq(nominationSignatures.podcastId, podcastId), eq(nominationSignatures.nomineeProfileId, profileId));
  const [votes, votes7d, comments, [shares]] = await Promise.all([
    countWhere(db, pair),
    countWhere(db, and(pair, gt(nominationSignatures.createdAt, WEEK))),
    countWhere(db, and(pair, sql<boolean>`${nominationSignatures.comment} IS NOT NULL AND length(trim(${nominationSignatures.comment})) > 0`)),
    db.select({ n: count() }).from(nominationShares).where(and(eq(nominationShares.podcastId, podcastId), eq(nominationShares.nomineeProfileId, profileId))),
  ]);
  return { votes, votes7d, comments, shares: Number(shares?.n ?? 0) };
}

async function podcastCounts(db: Db, podcastId: string): Promise<HubCounts> {
  const show = eq(nominationSignatures.podcastId, podcastId);
  const name = sql<string | null>`coalesce(nullif(trim(concat_ws(' ', ${profiles.firstName}, ${profiles.lastName})), ''), ${profiles.username}, ${profiles.xHandle})`;
  const votesCol = count();
  const [votes, votes7d, [guests], [top]] = await Promise.all([
    countWhere(db, show),
    countWhere(db, and(show, gt(nominationSignatures.createdAt, WEEK))),
    db.select({ n: countDistinct(nominationSignatures.nomineeProfileId) }).from(nominationSignatures).where(show),
    db
      .select({ name, votes: votesCol })
      .from(nominationSignatures)
      .innerJoin(profiles, eq(profiles.id, nominationSignatures.nomineeProfileId))
      .where(show)
      .groupBy(profiles.id, profiles.firstName, profiles.lastName, profiles.username, profiles.xHandle)
      .orderBy(desc(votesCol), asc(name))
      .limit(1),
  ]);
  return { votes, votes7d, nominations: Number(guests?.n ?? 0), top: top ? { name: top.name, votes: Number(top.votes) } : null };
}

async function speakerCounts(db: Db, profileId: string): Promise<HubCounts> {
  const person = eq(nominationSignatures.nomineeProfileId, profileId);
  const votesCol = count();
  const [votes, votes7d, [shows], [top]] = await Promise.all([
    countWhere(db, person),
    countWhere(db, and(person, gt(nominationSignatures.createdAt, WEEK))),
    db.select({ n: countDistinct(nominationSignatures.podcastId) }).from(nominationSignatures).where(person),
    db
      .select({ name: podcasts.name, votes: votesCol })
      .from(nominationSignatures)
      .innerJoin(podcasts, eq(podcasts.id, nominationSignatures.podcastId))
      .where(person)
      .groupBy(podcasts.id, podcasts.name)
      .orderBy(desc(votesCol), asc(podcasts.name))
      .limit(1),
  ]);
  return { votes, votes7d, shows: Number(shows?.n ?? 0), top: top ? { name: top.name, votes: Number(top.votes) } : null };
}

/** The page's figures (no grant check: callers have already checked it). */
export function hubCounts(db: Db, ref: HubEntityRef): Promise<HubCounts> {
  if (ref.kind === "nomination") return nominationCounts(db, ref.podcastId!, ref.profileId!);
  if (ref.kind === "podcast") return podcastCounts(db, ref.podcastId!);
  return speakerCounts(db, ref.profileId!);
}

/** "Richard Heart, 1,186 votes", or null when either half is missing. */
function topLabel(top: HubCounts["top"]): string | null {
  if (!top?.name || !top.name.trim()) return null;
  return `${top.name}, ${top.votes.toLocaleString("en-US")} votes`;
}

/** Unknown, not empty, until the milestone reads fill them in. */
const PENDING_STATS: HubStat[] = [
  { id: "next", label: "Next milestone", value: null },
  { id: "lastPost", label: "Last post", value: null },
];

function statsFor(kind: HubEntityRef["kind"], c: HubCounts): HubStat[] {
  if (kind === "nomination") {
    return [
      { id: "votes", label: "Votes", value: c.votes },
      { id: "votes7d", label: "Votes, last 7 days", value: c.votes7d },
      { id: "comments", label: "Comments", value: c.comments ?? null },
      { id: "shares", label: "Shares", value: c.shares ?? null },
      ...PENDING_STATS,
    ];
  }
  if (kind === "podcast") {
    return [
      { id: "votes", label: "Votes across nominations", value: c.votes },
      { id: "votes7d", label: "Votes, last 7 days", value: c.votes7d },
      { id: "nominations", label: "Guests nominated", value: c.nominations ?? null },
      { id: "top", label: "Top guest", value: topLabel(c.top) },
      ...PENDING_STATS,
    ];
  }
  return [
    { id: "votes", label: "Votes across shows", value: c.votes },
    { id: "votes7d", label: "Votes, last 7 days", value: c.votes7d },
    { id: "shows", label: "Shows nominated on", value: c.shows ?? null },
    { id: "top", label: "Top show", value: topLabel(c.top) },
    ...PENDING_STATS,
  ];
}

/** The speaker's own view override (`profiles.page_config.view_override`); see lib/profile/viewOverride.ts. */
async function profileView(db: Db, profileId: string): Promise<HubProfileView> {
  const [row] = await db.select({ pageConfig: profiles.pageConfig }).from(profiles).where(eq(profiles.id, profileId)).limit(1);
  const override = (row?.pageConfig as { view_override?: unknown } | null)?.view_override;
  return override === "speaker" || override === "fan" ? override : null;
}

/** A podcast's own pledging switch; a show that never set it follows the global default (`isDefault`). */
async function podcastPledgeSwitch(db: Db, podcastId: string): Promise<{ enabled: boolean; isDefault: boolean }> {
  const [[row], gating] = await Promise.all([
    db.select({ pageConfig: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1),
    getPledgeGating(db),
  ]);
  return showPledgeSetting(row?.pageConfig, gating.enabledByDefault);
}

const unknownOnFailure = <T>(read: Promise<T>, what: string): Promise<T | null> =>
  read.catch((error) => {
    reportError(error, { where: `hub overview: ${what}` });
    return null;
  });

export async function hubOverview(db: Db, input: { ref: HubEntityRef; actor: HubActor }): Promise<HubOverview> {
  const { ref } = input;
  await requireHubRole(db, { actor: input.actor, podcastId: managedPodcastId(ref) });
  const base = { nextMilestone: null, lastPost: null };
  if (ref.kind === "nomination") {
    const [counts, pledging] = await Promise.all([
      hubCounts(db, ref),
      unknownOnFailure(readNominationPledging(db, ref.podcastId!, ref.profileId!), "nomination pledging"),
    ]);
    return { ...base, stats: statsFor(ref.kind, counts), nominationPledging: pledging };
  }
  if (ref.kind === "podcast") {
    const [counts, pledge] = await Promise.all([hubCounts(db, ref), unknownOnFailure(podcastPledgeSwitch(db, ref.podcastId!), "pledge switch")]);
    return { ...base, stats: statsFor(ref.kind, counts), pledgeEnabled: pledge?.enabled ?? null, pledgeEnabledIsDefault: pledge?.isDefault ?? null };
  }
  const [counts, view] = await Promise.all([hubCounts(db, ref), profileView(db, ref.profileId!)]);
  return { ...base, stats: statsFor(ref.kind, counts), profileView: view };
}
