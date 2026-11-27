import type { Nominee, OrbitPod, RelatedItem, WallShow } from "@/lib/landing/data";
import { diversifyActivity } from "@/lib/activity/diversify";
import { GRID_MIN_VOTES } from "@/lib/landing/logic";
import {
  boostCardFields,
  pledgeCardFields,
  type NominationBoostTotals,
  type NominationPledgeTotals,
} from "@/lib/pledging/nominationTotals";
import type {
  ActivityRow,
  PlatformStat,
} from "@/lib/landing/signalData";

export const NOMINEE_LIMIT = 64;
/**
 * A far wider page of the SAME aggregate, read only to build the related maps
 * and the per-speaker nomination counts — never shipped to the client.
 *
 * The trending-speakers rail is ranked over a 7-day window by a different
 * source (loadTrendingSpeakers), so someone hot this week is routinely outside
 * the all-time top NOMINEE_LIMIT pairings. When that happened the rail rendered
 * their row with NO show marks at all, which reads as "nobody wants them on
 * anything" rather than as a lookup miss.
 */
export const RELATED_LIMIT = 400;
/**
 * How wide to fish for sampling material — deliberately far more than the band
 * renders. One fan can own an entire evening of votes (prod, 2026-08-11: 7 of
 * the 8 newest rows were the same person), so a per-actor cap has nothing to
 * work with unless the pool reaches well past them.
 */
export const ACTIVITY_LIMIT = 200;
/** Diversified rows that lead the All tab. */
const ACTIVITY_LEAD = 16;
/** Newest rows kept per kind behind the lead, so the per-kind tabs stay fed. */
const ACTIVITY_PER_KIND = 12;

export interface DelphiLandingTotals {
  podcasts: number;
  speakers: number;
  nominations: number;
  votes: number;
  profiles: number;
}

function cleanHandle(value: unknown): string {
  return String(value ?? "").replace(/^@/, "").toLowerCase();
}

function displayName(profile: any, handle: string): string {
  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ");
  return fullName || cleanHandle(profile?.x_handle) || handle;
}

function shortName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function nominationKey(nomination: Pick<Nominee, "handle" | "showSlug">): string {
  return `${cleanHandle(nomination.handle)}::${nomination.showSlug}`;
}

function compactNumber(value: number): string {
  return Math.max(0, value).toLocaleString("en-US");
}

export function mergeByKey<T>(live: T[], fallback: T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const item of [...live, ...fallback]) {
    const key = keyOf(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

export function mapNominationRow(
  row: any,
  pledgeTotals?: NominationPledgeTotals,
  boostTotals?: NominationBoostTotals,
): Nominee | null {
  const handle = cleanHandle(row?.x_handle ?? row?.nominee?.x_handle);
  const podcast = row?.podcast;
  if (!handle || !podcast?.slug || !podcast?.name) return null;
  const name = displayName(row?.nominee, handle);
  // Slug-first like every other nomination link in the app: works for
  // X-less nominees too, and a bare-handle URL just 308-redirects here anyway.
  const slug: string | null = row?.nominee?.slug ?? null;
  return {
    handle,
    slug,
    name,
    shortName: shortName(name),
    imageUrl: row?.nominee?.image_url ?? "",
    votes: Number(row?.votes_count) || 0,
    showId: podcast?.id ?? undefined,
    showName: podcast.name,
    showSlug: podcast.slug,
    showImageUrl: podcast.image_url ?? "",
    href: `/podcasts/${podcast.slug}/guests/${slug || handle}`,
    // Absent, not zero, when this nomination carries no money (P6a U2). The
    // lookup is optional because this mapper also runs where no pledge read
    // happened, and a missing read must read as "no chip", never as a zero.
    ...pledgeCardFields(pledgeTotals?.totalsForSlug(podcast.id, slug) ?? null),
    ...boostCardFields(boostTotals?.totalsForHandle(podcast.id, handle) ?? null),
  };
}

/**
 * Built from the WIDE pool but emitted only for the keys the page actually
 * renders — the maps exist to fill marks beside a row, so an entry for a
 * speaker or show nothing links to is pure payload.
 */
export function relatedMaps(
  nominees: Nominee[],
  keep: { handles: ReadonlySet<string>; slugs: ReadonlySet<string> },
): {
  showTopSpeakers: Record<string, RelatedItem[]>;
  speakerTopShows: Record<string, RelatedItem[]>;
  /** Distinct shows a speaker has an open nomination on. */
  speakerNominations: Record<string, number>;
} {
  const byShow = new Map<string, Nominee[]>();
  const bySpeaker = new Map<string, Nominee[]>();
  for (const nominee of nominees) {
    byShow.set(nominee.showSlug, [...(byShow.get(nominee.showSlug) ?? []), nominee]);
    bySpeaker.set(nominee.handle, [...(bySpeaker.get(nominee.handle) ?? []), nominee]);
  }

  // Counted over the wide pool, so this is the speaker's real number of open
  // nominations and not just how many happened to survive the payload slice.
  const speakerNominations: Record<string, number> = {};
  for (const [handle, rows] of Array.from(bySpeaker.entries())) {
    if (!keep.handles.has(handle)) continue;
    speakerNominations[handle] = new Set(rows.map((row) => row.showSlug)).size;
  }

  const showTopSpeakers: Record<string, RelatedItem[]> = {};
  for (const [slug, rows] of Array.from(byShow.entries())) {
    if (!keep.slugs.has(slug)) continue;
    showTopSpeakers[slug] = rows
      .sort((a, b) => b.votes - a.votes)
      .slice(0, 3)
      .map((row) => ({
        name: row.name,
        imageUrl: row.imageUrl,
        votes: row.votes,
        href: row.href,
      }));
  }

  const speakerTopShows: Record<string, RelatedItem[]> = {};
  for (const [handle, rows] of Array.from(bySpeaker.entries())) {
    if (!keep.handles.has(handle)) continue;
    speakerTopShows[handle] = rows
      .sort((a, b) => b.votes - a.votes)
      .slice(0, 3)
      .map((row) => ({
        name: row.showName,
        imageUrl: row.showImageUrl,
        votes: row.votes,
        href: `/podcasts/${row.showSlug}`,
      }));
  }
  return { showTopSpeakers, speakerTopShows, speakerNominations };
}

/**
 * The trending rails' marks and counts, read PER ROW rather than fished out of
 * the ranked pool above.
 *
 * The pool is the top RELATED_LIMIT nominations BY VOTES across the whole
 * catalogue, and most nominations carry one or two votes — so anything below
 * that cutoff is invisible to it. Measured on prod 2026-08-12: Modern Wisdom's
 * five nominations are 3/1/1/1/1 votes, so exactly one cleared the bar and the
 * row rendered "5 nominations" beside a single face. The speaker side was worse:
 * both the count AND the marks came from the pool, so the row stated
 * "1 nomination" for someone who has several — a wrong number rather than a
 * visibly missing mark.
 *
 * The RPC takes p_podcast_id and p_x_handle (matched case- and @-insensitively),
 * so each rendered row can be asked about directly. That is a handful of small
 * scoped reads at ISR time instead of one big ranked read, and it cannot
 * under-report by construction.
 */
export const RAIL_MARKS = 3;
/** Distinct shows counted per speaker; far above any real nominee's spread. */
export const SPEAKER_SHOW_SCAN = 100;

export function buildOrbitPods(
  nominees: Nominee[],
  wallShows: WallShow[],
  fallback: OrbitPod[],
): OrbitPod[] {
  const showMap = new Map(wallShows.map((show) => [show.slug, show]));
  return fallback.map((pod) => {
    const show = showMap.get(pod.slug);
    const speakers = nominees
      .filter((nominee) => nominee.showSlug === pod.slug)
      .sort((a, b) => b.votes - a.votes)
      .slice(0, 4)
      .map((nominee) => ({
        name: nominee.name,
        imageUrl: nominee.imageUrl,
        votes: nominee.votes,
        href: nominee.href,
      }));
    return {
      ...pod,
      name: show?.name ?? pod.name,
      imageUrl: show?.imageUrl ?? pod.imageUrl,
      nominations: show?.nominations ?? pod.nominations,
      votes: show?.votes ?? pod.votes,
      speakers: speakers.length > 0 ? speakers : pod.speakers,
    };
  });
}


export const FEATURED_COUNT = 5;
/** The trending pool behind the carousel and the grid: comfortably clear of FEATURED_COUNT + the grid's 6. */
export const TRENDING_POOL = 14;
/**
 * Grid slots the safety net below tries to keep populated (FeaturedNominations.tsx's
 * GRID_SIZE is 6; this stays a little under it so dedup-by-handle+show losses in
 * gridNominations don't flip a "populated" pool back into a thin one).
 */
const MIN_GRID_FILL = 4;

/**
 * The "hottest" grid: /explore's actual definition of "Trending" — NOT the
 * nominees who happen to have a vote in the exact last 7 days (that set is
 * often too thin to fill a grid on its own; a real nominee with zero votes
 * this specific week is not "not trending", it just has no momentum signal).
 * /explore reorders its full all-time pool by a real 7-day vote count, all-
 * time votes as the tiebreak (components/explore-delphi/exploreLogic.ts's
 * sortNominations "trending" case) — this ports the same shape here: the
 * `hot` rows (a real 7-day-scoped RPC call) supply the momentum count keyed
 * onto the real all-time `nominees` pool, which is what actually gets shown
 * and sliced to `limit`, so the grid always has real material regardless of
 * how many nominees voted in the exact last 7 days.
 */
export function rankByRecentMomentum(
  nominees: Nominee[],
  hot: { handle: string; showSlug: string; votes: number }[],
  limit: number,
): Nominee[] {
  const votes7dByKey = new Map(hot.map((row) => [`${cleanHandle(row.handle)}::${row.showSlug}`, row.votes]));
  return [...nominees]
    .filter((n) => n.showId)
    .sort((a, b) => {
      const av = votes7dByKey.get(nominationKey(a)) ?? 0;
      const bv = votes7dByKey.get(nominationKey(b)) ?? 0;
      return bv - av || b.votes - a.votes || a.handle.localeCompare(b.handle);
    })
    .slice(0, limit);
}

/**
 * Decides whether the momentum pool is fit to back both the carousel and the
 * grid, or whether it's a thin hot-this-week window that needs the all-time
 * fallback. `hotNominees` isn't filtered to real 7-day-hot rows — its tail is
 * backfilled by all-time votes for anyone with zero recent momentum (see
 * rankByRecentMomentum) — so it will almost always contain AT LEAST ONE
 * high-all-time-vote nominee even when the rest of the pool is thin. Checking
 * "does anyone clear GRID_MIN_VOTES" is therefore not a real thinness check:
 * that one nominee becomes a featured card (loadFeaturedDetails takes the
 * top FEATURED_COUNT by votes) and the remaining thin pool still leaves the
 * grid nearly empty. Require enough eligible nominees to survive that
 * exclusion and still fill the grid.
 */
export function selectTrendingPool(
  hotNominees: Nominee[],
  allNominees: Nominee[],
  limit: number,
): Nominee[] {
  const eligibleForGrid = hotNominees.filter((n) => n.votes >= GRID_MIN_VOTES).length;
  if (eligibleForGrid >= FEATURED_COUNT + MIN_GRID_FILL) return hotNominees;
  return [...allNominees].filter((n) => n.showId).sort((a, b) => b.votes - a.votes).slice(0, limit);
}

/** The signal band's two counter groups from the site's totals. */
export function statsFromTotals(metrics: DelphiLandingTotals): { communityStats: PlatformStat[]; directoryStats: PlatformStat[] } {
  const communityStats: PlatformStat[] = [
    { value: compactNumber(Number(metrics.nominations) || 0), label: "Nominations", backed: true },
    { value: compactNumber(Number(metrics.votes) || 0), label: "Votes cast", backed: true },
    { value: compactNumber(Number(metrics.profiles) || 0), label: "Fans", backed: true },
  ];
  const directoryStats: PlatformStat[] = [
    { value: compactNumber(Number(metrics.podcasts) || 0), label: "Podcasts", backed: true },
    { value: compactNumber(Number(metrics.speakers) || 0), label: "Speakers", backed: true },
  ];
  return { communityStats, directoryStats };
}

/** `get_public_pledge_activity` rows as the band's lines (the frozen read's own naming, never re-derived). */
export function pledgeActivityRows(pledges: any[]): ActivityRow[] {
  return pledges.map((pledge) => {
    const handle = cleanHandle(pledge.nominee_x_handle);
    // Slug-first, like every other nomination link in the app: an X-less nominee
    // has no handle at all, and a handle-form URL just 308-redirects.
    const guestKey = pledge.nominee_slug || handle;
    return {
      id: `pledge-${pledge.pledge_id}`,
      kind: "pledge" as const,
      // The RPC has already applied the privacy predicate and the name
      // resolution, including refusing an email-shaped Stripe snapshot.
      actorName: pledge.display_name || "A backer",
      actorImage: pledge.avatar_url ?? "",
      target: pledge.nominee_name || (handle ? `@${handle}` : "a speaker"),
      podcastName: pledge.podcast_name ?? "a podcast",
      href: pledge.podcast_slug && guestKey ? `/podcasts/${pledge.podcast_slug}/guests/${guestKey}` : "/explore",
      createdAt: pledge.created_at,
      pledgeAmountCents: Number(pledge.total_amount_cents) || 0,
    };
  });
}

/**
 * The band's rows, newest first, then cut: the All tab leads with a DIVERSIFIED sample (recency
 * alone renders as one fan voting over and over; the same rules as GET /api/v2/activity?diversify=true),
 * and behind it the newest of each kind keep the per-kind tabs fed.
 */
export function composeActivityRows(rows: ActivityRow[]): ActivityRow[] {
  const merged = [...rows].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const lead = diversifyActivity(merged, {
    limit: ACTIVITY_LEAD,
    actorKey: (row) => row.actorName.toLowerCase(),
    isVote: (row) => row.kind === "vote",
    idOf: (row) => row.id,
  });
  const leadIds = new Set(lead.map((row) => row.id));
  const perKind = new Map<ActivityRow["kind"], number>();
  const tail: ActivityRow[] = [];
  for (const row of merged) {
    if (leadIds.has(row.id)) continue;
    const used = perKind.get(row.kind) ?? 0;
    if (used >= ACTIVITY_PER_KIND) continue;
    perKind.set(row.kind, used + 1);
    tail.push(row);
  }
  return [...lead, ...tail];
}

export function readingTime(markdown: string | null | undefined): string {
  const words = String(markdown ?? "").trim().split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.ceil(words / 225))} min read`;
}

