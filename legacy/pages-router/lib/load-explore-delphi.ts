/**
 * Server data for the delphi-styled /explore page. Reads only — every number
 * on the page comes from here, and everything here is an existing RPC/table.
 *
 * Image URLs are normalized to RENDER-READY form in this file, once, because
 * the three sources disagree (g66/g67): trending podcasts arrive ALREADY
 * proxied from loadTrendingPodcasts, nomination-RPC artwork/avatars arrive
 * raw, and profiles.image_url is frequently a bare storage filename that must
 * go through getAvatarImageUrl before the proxy or the proxy throws.
 */

import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { loadTrendingPodcasts } from "@/lib/load-podcasts";
import {
  loadTrendingSpeakers,
  loadHottestNominationsForSpeakersPage,
  type ServerHottestNomination,
} from "@/lib/load-speakers";
import { loadGlobalCounters } from "@/lib/load-home";
import { profileUrl } from "@/lib/seo/profileUrl";
import { getAvatarImageUrl } from "@/utils/utils";
import { isValidCategorySlug, categoryDomainOf, FEATURED_DOMAINS } from "@/constants/categories";
import { loadNominationMoneyTotals } from "@/services/pledges/totals";
import {
  boostCardFields,
  pledgeCardFields,
  type NominationBoostTotals,
  type NominationPledgeTotals,
} from "@/lib/pledging/nominationTotals";
import {
  loadNominationActivityBatch,
  loadNomineeProfileIdsBySlug,
  type NominationActivityRequest,
} from "@/lib/nomination/nominationActivity";
import { nominationActivityKey } from "@/lib/nomination/activityTypes";
import { imageUrlOr } from "@/lib/images/renderable";
import type {
  ExploreDelphiData,
  ExploreNomination,
  ExploreQuestionCard,
} from "@/lib/explore/types";

type Backend = ReturnType<typeof createBackendSupabaseClient>;

/** The nomination RPC takes a day window, not "all time" — ten years predates
 *  the platform, so this window IS all time without widening the loader's API. */
const ALL_TIME_DAYS = 3650;

export function renderableAvatar(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const resolved = getAvatarImageUrl(raw) ?? raw;
    return imageUrlOr(resolved) || null;
  } catch {
    return null;
  }
}

export function renderableArtwork(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    return imageUrlOr(raw) || null;
  } catch {
    return null;
  }
}

export function toNomination(
  row: ServerHottestNomination,
  votes7dByKey: ReadonlyMap<string, number>,
  catsById: ReadonlyMap<string, string[]>,
  pledgeTotals: NominationPledgeTotals,
  boostTotals: NominationBoostTotals,
  idsBySlug: ReadonlyMap<string, string>,
): ExploreNomination {
  // Keyed on the profile slug, not x_handle: two different X-less nominees
  // on the same podcast both have x_handle === "", so a handle-keyed id would
  // collide (duplicate React key -> broken card identity/navigation).
  const id = `${row.podcast.id}:${row.slug || row.x_handle}`;
  const tags = catsById.get(row.podcast.id) ?? [];
  // Found by SLUG because that is the identity this loader holds -- the
  // nomination RPC returns no profile id. `totalsForSlug` refuses a blank slug,
  // so an X-less nominee cannot inherit the show's podcast-level pledges.
  const pledged = pledgeTotals.totalsForSlug(row.podcast.id, row.slug);
  // Boosts are handle-keyed (their table predates slug canonicalization); an
  // X-less nominee simply has no boost row to find, which is also true in fact.
  const boosted = boostTotals.totalsForHandle(row.podcast.id, row.x_handle);
  return {
    id,
    podcastId: row.podcast.id,
    guest: row.display_name,
    guestImage: renderableAvatar(row.nominee_image_url),
    xHandle: row.x_handle,
    nomineeSlug: row.slug,
    // The RPC returns a slug, never an id; resolved once for the whole page so
    // an X-less nominee still has an identity to key on.
    nomineeProfileId: row.slug ? idsBySlug.get(row.slug) ?? null : null,
    podcast: row.podcast.name,
    podcastSlug: row.podcast.slug,
    podcastImage: renderableArtwork(row.podcast.image_url),
    votes: row.votes_count,
    votes7d: votes7dByKey.get(id) ?? 0,
    tags,
    domains: Array.from(new Set(tags.map(categoryDomainOf).filter((d): d is string => d !== null))),
    // Guest URLs are canonical on profiles.slug, not x_handle (X-less
    // nominees have no handle at all, and a handle-form URL just
    // 308-redirects here anyway).
    href: `/podcasts/${row.podcast.slug}/guests/${row.slug || row.x_handle}`,
    // Spread rather than set to 0: the fields are ABSENT when there is no money,
    // so a card cannot render a zero it was never given (P6a's display law).
    ...pledgeCardFields(pledged),
    ...boostCardFields(boosted),
  };
}

export async function loadCategoriesById(
  supabase: Backend,
  podcastIds: string[],
): Promise<Map<string, string[]>> {
  if (podcastIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from("podcasts")
    .select("id, categories")
    .in("id", podcastIds);
  if (error || !Array.isArray(data)) {
    if (error) console.error("explore-delphi categories lookup failed:", error);
    return new Map();
  }
  return new Map(
    data.map((r: any) => [
      String(r.id),
      (Array.isArray(r.categories) ? r.categories : []).filter(isValidCategorySlug),
    ]),
  );
}

/**
 * Top questions, globally. The public /api/v2/topics route requires a
 * podcast_id, so this is a direct server read: recent user-filed questions
 * (AI-seeded rows filtered — the homepage v7 precedent), vote counts from the
 * topic_votes aggregate, ranked votes-then-recency. A question whose podcast
 * or speaker can't be resolved doesn't render — no unattributed rows.
 */
export async function loadTopQuestions(supabase: Backend): Promise<ExploreQuestionCard[]> {
  try {
    const { data, error } = await supabase
      .from("topics")
      .select("id, title, podcast_id, speaker_x_handle, created_at, topic_votes(count)")
      .eq("type", "question")
      // .neq alone drops NULL-source rows (NULL comparisons are unknown in
      // PostgREST), and user-filed topics may carry a null source.
      .or("source.is.null,source.neq.ai")
      .not("podcast_id", "is", null)
      .not("speaker_x_handle", "is", null)
      .order("created_at", { ascending: false })
      .limit(60);
    if (error || !Array.isArray(data)) {
      if (error) console.error("explore-delphi questions lookup failed:", error);
      return [];
    }

    const ranked = data
      .map((row: any) => ({
        row,
        votes: Number(row.topic_votes?.[0]?.count) || 0,
      }))
      .sort(
        (a, b) =>
          b.votes - a.votes ||
          String(b.row.created_at).localeCompare(String(a.row.created_at)) ||
          String(a.row.id).localeCompare(String(b.row.id)),
      )
      .slice(0, 10);
    if (ranked.length === 0) return [];

    const podcastIds = Array.from(new Set(ranked.map((r) => String(r.row.podcast_id))));
    // topics.speaker_x_handle and profiles.x_handle share the canonical
    // @-prefixed lowercase form, so the join is a verbatim .in().
    const handles = Array.from(new Set(ranked.map((r) => String(r.row.speaker_x_handle))));

    const [podsRes, profilesRes] = await Promise.all([
      supabase.from("podcasts").select("id, name, slug, image_url").in("id", podcastIds),
      supabase
        .from("profiles")
        .select("x_handle, slug, first_name, last_name, image_url")
        .in("x_handle", handles),
    ]);

    const podById = new Map((podsRes.data ?? []).map((p: any) => [String(p.id), p]));
    const profByHandle = new Map(
      (profilesRes.data ?? []).map((p: any) => [String(p.x_handle || "").toLowerCase(), p]),
    );

    return ranked.flatMap(({ row, votes }) => {
      const pod = podById.get(String(row.podcast_id));
      const prof = profByHandle.get(String(row.speaker_x_handle).toLowerCase());
      if (!pod || !prof || !pod.slug) return [];
      const bareHandle = String(row.speaker_x_handle).replace(/^@/, "").toLowerCase();
      const guest =
        [prof.first_name, prof.last_name].filter(Boolean).join(" ") || bareHandle;
      return [
        {
          id: String(row.id),
          text: String(row.title),
          votes,
          guest,
          guestImage: renderableAvatar(prof.image_url),
          podcast: String(pod.name),
          podcastImage: renderableArtwork(pod.image_url),
          // Slug-first like every other nomination link here, plus ?f=shape
          // so tapping a question lands the reader straight on Topics &
          // Questions instead of the top of the nomination page.
          href: `/podcasts/${pod.slug}/guests/${prof.slug || bareHandle}?f=shape`,
        },
      ];
    });
  } catch (e) {
    console.error("explore-delphi questions failed:", e);
    return [];
  }
}

/**
 * Fills in each card's `activity` IN PLACE, from one batched read.
 *
 * In place because the three lists share objects by identity in practice and a
 * copy would have to be threaded back through four call sites; the objects are
 * this loader's own, built a few lines above and not yet visible to anyone.
 */
export async function attachExploreActivity(
  supabase: Backend,
  pools: ExploreNomination[][],
): Promise<void> {
  const requestFor = (n: ExploreNomination): NominationActivityRequest => ({
    podcastId: n.podcastId,
    nomineeProfileId: n.nomineeProfileId ?? null,
    xHandle: n.xHandle || null,
  });

  const requests = new Map<string, NominationActivityRequest>();
  for (const nomination of pools.flat()) {
    const key = nominationActivityKey(requestFor(nomination));
    if (key && !requests.has(key)) requests.set(key, requestFor(nomination));
  }
  if (requests.size === 0) return;

  const buckets = await loadNominationActivityBatch(supabase, Array.from(requests.values()));
  for (const nomination of pools.flat()) {
    const key = nominationActivityKey(requestFor(nomination));
    const rows = key ? buckets.get(key) : undefined;
    if (rows && rows.length > 0) nomination.activity = rows;
  }
}

export async function loadExploreDelphiData(): Promise<ExploreDelphiData> {
  const supabase = createBackendSupabaseClient();

  const [allTime, week, rising30, newest, podcasts, speakers, totals, questions] = await Promise.all([
    loadHottestNominationsForSpeakersPage({ limit: 24, days: ALL_TIME_DAYS }),
    // Wider than the grid so a grid row missing here genuinely means zero
    // votes this week, not "outside the top N".
    loadHottestNominationsForSpeakersPage({ limit: 48, days: 7 }),
    loadHottestNominationsForSpeakersPage({ limit: 12, days: 30 }),
    // "New" sort: real creation-date ordering (first_vote_at), not vote count —
    // ALL_TIME_DAYS so a nomination with zero recent activity still surfaces.
    loadHottestNominationsForSpeakersPage({ limit: 24, days: ALL_TIME_DAYS, sortBy: "created_at" }),
    loadTrendingPodcasts(10, 30),
    loadTrendingSpeakers({ limit: 12 }),
    loadGlobalCounters(),
    loadTopQuestions(supabase),
  ]);

  const podcastIds = Array.from(
    new Set([...allTime, ...rising30, ...newest].map((n) => n.podcast.id)),
  );
  // One batch pledge read for the whole page rather than one per card. It holds
  // the ANON client, and pledges are REVOKEd from anon, so this is the one read
  // here that needs its own service-role client (see loadNominationTotals).
  const [catsById, moneyTotals, idsBySlug] = await Promise.all([
    loadCategoriesById(supabase, podcastIds),
    loadNominationMoneyTotals({ podcastIds }),
    // One slug → id lookup for the whole page: it feeds both the money hovers
    // and the activity ticker, and it is what lets an X-less nominee key at all.
    loadNomineeProfileIdsBySlug(
      supabase,
      [...allTime, ...rising30, ...newest].map((r) => r.slug),
    ),
  ]);
  const pledgeTotals = moneyTotals.pledges;
  const boostTotals = moneyTotals.boosts;
  // Same slug-first key as toNomination's `id`, or the lookup misses for
  // every X-less nominee.
  const votes7dByKey = new Map(
    week.map((w) => [`${w.podcast.id}:${w.slug || w.x_handle}`, w.votes_count]),
  );

  const nominations = allTime.map((r) => toNomination(r, votes7dByKey, catsById, pledgeTotals, boostTotals, idsBySlug));
  // Rising rows keep their own window's count: `votes` here is votes gained in
  // the last 30 days, and the rail labels it "votes this month" so the same
  // field never claims two different windows.
  const rising = rising30.map((r) => toNomination(r, votes7dByKey, catsById, pledgeTotals, boostTotals, idsBySlug));
  // Server-ordered by first_vote_at desc — the "New" sort pool consumes it
  // as-is (see sortNominations's "new" case).
  const newestCards = newest.map((r) => toNomination(r, votes7dByKey, catsById, pledgeTotals, boostTotals, idsBySlug));

  // ONE activity read for every card the page can render — the grid, the "New"
  // pool, the tag shelves and the rising rail all draw from these three lists,
  // and they overlap heavily, so the requests are deduped by key first.
  const activityAsOf = new Date().toISOString();
  await attachExploreActivity(supabase, [nominations, rising, newestCards]);

  return {
    totals,
    nominations,
    rising,
    newest: newestCards,
    activityAsOf,
    podcasts: podcasts
      .filter((p) => p.slug)
      .map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug as string,
        // Already proxied inside loadTrendingPodcasts — re-proxying 404s (g67).
        image: p.image_url || null,
        nominations: p.nominations_count ?? 0,
        votes: p.votes_count ?? 0,
        votesPeriod: (p as any).votes_count_period ?? 0,
        href: `/podcasts/${p.slug}`,
      })),
    speakers: speakers.map((s) => ({
      handle: s.x_handle,
      name: s.display_name,
      image: renderableAvatar(s.image_url),
      votes: s.votes_count,
      votesPeriod: s.votes_count_period,
      // Canonical on profiles.slug, not x_handle (same rule as toNomination above).
      href: profileUrl(s.slug || s.x_handle),
    })),
    questions,
    // Fixed, hand-picked domain pills (not derived from the loaded set) — see
    // FEATURED_DOMAINS. Count is still real: how many of the all-time top
    // nominations carry that domain.
    tags: FEATURED_DOMAINS.map((domain) => ({
      slug: domain,
      label: domain,
      count: nominations.filter((n) => n.domains.includes(domain)).length,
    })),
  };
}
