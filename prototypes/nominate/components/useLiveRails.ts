import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CATALYST_RESEARCH_POLL_INTERVAL_MS,
  CATALYST_RESEARCH_POLL_WINDOW_MS,
  type CatalystResearchTriggerStatus,
} from "@/constants/catalystResearch";
import {
  CATEGORY_POOL_SIZE,
  RAIL_PAGE_SIZE,
  SPEAKER_CATEGORY_POOL_SIZE,
  dedupeByKey,
  kolToSpeaker,
  matchesDomain,
  nominateKeys,
  pairStatusFrom,
  pairRowFor,
  pairStatusUrl,
  podcastToShow,
  profileToSpeaker,
  showDefaultsUrl,
  showSearchUrl,
  speakerDefaultsUrl,
  speakerSearchUrl,
  unwrap,
  type KolRow,
  type LiveShow,
  type LiveSpeaker,
  type PairStatus,
  type LiveRecommendation,
  type NominationSearchRow,
  type PodcastRow,
  type ProfileRow,
  recommendationsFromRows,
  recommendationsUrl,
  catalystsUrl,
  catalystResearchUrl,
  taggableCatalysts,
  type CatalystRow,
  type TagCatalyst,
  customCardsUrl,
  nominationCustomCards,
  type CustomCardRow,
} from "./liveData";
import { isWebSpeaker, type RailTab } from "./logic";
import type { NominationCustomCard } from "./shareCard";

/**
 * The rails' queries. TanStack rather than SWR because /nominate mounts its own
 * QueryClient and CLAUDE.md's standard is that new fetching goes through
 * TanStack; SWR is legacy and must not grow.
 *
 * Two behaviours worth knowing before changing anything here:
 *
 * - A SEARCH IS SERVER-ORDERED AND SERVER-FILTERED. These hooks never re-sort
 *   or re-filter what comes back. Client-side sorting over a paginated server
 *   result would reorder page one and call it a ranking.
 * - THERE IS NO SNAPSHOT FALLBACK. The rails used to derive from a frozen
 *   2026-07-31 pull; a load failure now surfaces as an error state rather than
 *   quietly serving a stale roster. This page WRITES votes, and a stale tile
 *   invites a vote on a profile that may no longer exist.
 */

/** Two characters is where searching starts paying for itself. */
const MIN_QUERY = 2;

async function getJson(url: string, what: string): Promise<unknown> {
  const res = await fetch(url);
  // A non-2xx still carries the standard envelope, so let unwrap read the
  // route's own user-facing message out of it rather than inventing one.
  const body = await res.json().catch(() => null);
  if (body) return body;
  throw new Error(`Could not load ${what}.`);
}

/*
 * THE WINDOW-EVENT BRIDGE, and why it exists. The rails' pagination trigger
 * and the speaker rail's category selection both live in SelectRail, and the
 * queries live here — with PairStage in between, which this review round
 * cannot edit (another agent owns it). So SelectRail dispatches these events
 * and the hooks listen, keyed by side, instead of the state flowing through
 * props. TODO(follow-up round): thread onEndReached / the speaker domain
 * through PairStage as ordinary props and delete all three event names.
 */
export const RAIL_END_EVENT = "nominate:rail-end";
export const RAIL_DOMAIN_EVENT = "nominate:rail-domain";
export const RAIL_FETCHING_EVENT = "nominate:rail-fetching";

export type RailSide = "speaker" | "show";

/** One fetched page: the rows the rail can use, plus how many the server
 *  actually sent — the mapped list under-counts (rows get dropped for missing
 *  identifiers), and "was the page full" is a question about the raw reply. */
interface RailPage<T> {
  items: T[];
  rawCount: number;
}

// Lives in liveData.ts (pure) so the App Router route's server reads share it.
export { dedupeByKey };

/**
 * Is there a next page worth asking for?
 *
 * A short raw page is the server saying "that is everything". A FULL page
 * that adds no new key means the route ignored `page` and replayed page one —
 * both search routes have Supabase fallback branches that take a limit but no
 * offset — and asking again would loop on identical pages forever.
 */
export function nextRailPage<T extends { key: string }>(
  lastPage: RailPage<T>,
  allPages: RailPage<T>[]
): number | undefined {
  if (lastPage.rawCount < RAIL_PAGE_SIZE) return undefined;
  if (allPages.length > 1) {
    const before = new Set(
      allPages.slice(0, -1).flatMap((p) => p.items.map((i) => i.key))
    );
    if (lastPage.items.every((i) => before.has(i.key))) return undefined;
  }
  return allPages.length + 1;
}

/**
 * Wire one rail's query to its SelectRail over the bridge: fetch the next
 * page when the rail reports its scroller near the end, and mirror the
 * in-flight state back so the rail can show its quiet "Loading more" row.
 */
function useRailEndBridge(
  side: RailSide,
  q: {
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => unknown;
  }
) {
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;

  useEffect(() => {
    const onEnd = (e: Event) => {
      const detail = (e as CustomEvent<{ side?: RailSide }>).detail;
      if (detail?.side !== side) return;
      // The guard, not the trigger, is what stops a scroll storm: reaching
      // the end fires many times, fetching happens once.
      if (hasNextPage && !isFetchingNextPage) fetchNextPage();
    };
    window.addEventListener(RAIL_END_EVENT, onEnd);
    return () => window.removeEventListener(RAIL_END_EVENT, onEnd);
  }, [side, hasNextPage, isFetchingNextPage, fetchNextPage]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent(RAIL_FETCHING_EVENT, { detail: { side, fetching: isFetchingNextPage } })
    );
  }, [side, isFetchingNextPage]);
}

/**
 * The speaker rail.
 *
 * An empty query asks /api/v2/kols for a server-ranked page WITH real counts.
 * A query goes to /api/v2/profiles/search, which returns identity only — so
 * those rows carry null counts and their tiles show no caption, which is the
 * truth rather than a zero.
 */
export function useSpeakerRail(tab: RailTab, query: string) {
  const trimmed = query.trim();
  const searching = trimmed.length >= MIN_QUERY;

  // The speaker rail's category pill lives inside SelectRail (PairStage only
  // wires a categories prop for shows), so the selection arrives over the
  // window bridge rather than as an argument. See the bridge comment above.
  const [domain, setDomain] = useState<string | null>(null);
  useEffect(() => {
    const onDomain = (e: Event) => {
      const detail = (e as CustomEvent<{ side?: RailSide; domain?: string | null }>).detail;
      if (detail?.side === "speaker") setDomain(detail.domain ?? null);
    };
    window.addEventListener(RAIL_DOMAIN_EVENT, onDomain);
    return () => window.removeEventListener(RAIL_DOMAIN_EVENT, onDomain);
  }, []);

  /*
   * The pill filters the DEFAULTS only. /api/v2/profiles/search selects
   * identity columns, so a searched row carries no categories at all —
   * filtering search results by domain would blank every search the moment a
   * pill is on, which reads as "search is broken", not as a filter.
   */
  const activeDomain = searching ? null : domain;
  // A filtered rail is one pool request (kols caps limit at 50), not pages.
  const pooled = activeDomain !== null;

  const q = useInfiniteQuery({
    queryKey: nominateKeys.speakers(tab, searching ? trimmed : "", activeDomain),
    initialPageParam: 1,
    queryFn: async ({ pageParam }): Promise<RailPage<LiveSpeaker>> => {
      const page = pageParam as number;
      if (searching) {
        const payload = await getJson(speakerSearchUrl(trimmed, page), "speakers");
        const rows = unwrap<ProfileRow[]>(payload, "speakers");
        const list = Array.isArray(rows) ? rows : [];
        return {
          items: list.map(profileToSpeaker).filter((s): s is LiveSpeaker => s !== null),
          rawCount: list.length,
        };
      }
      const payload = await getJson(
        speakerDefaultsUrl(tab, page, pooled ? SPEAKER_CATEGORY_POOL_SIZE : RAIL_PAGE_SIZE),
        "speakers"
      );
      const data = unwrap<{ kols?: KolRow[] }>(payload, "speakers");
      const raw = data.kols ?? [];
      const speakers = raw.map(kolToSpeaker).filter((s): s is LiveSpeaker => s !== null);
      if (pooled) {
        // Filter BEFORE truncating, or the pool was pulled for nothing.
        return {
          items: speakers.filter((s) => matchesDomain(s, activeDomain)).slice(0, RAIL_PAGE_SIZE),
          rawCount: raw.length,
        };
      }
      return { items: speakers, rawCount: raw.length };
    },
    getNextPageParam: (lastPage, allPages) =>
      pooled ? undefined : nextRailPage(lastPage, allPages),
    // A rail the fan is scrolling should not blink because a window refocused.
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    placeholderData: (previous) => previous,
  });

  useRailEndBridge("speaker", q);

  // The callers read a flat array, exactly as they did when this was a plain
  // useQuery — the pages are an implementation detail of the append.
  const data = useMemo(
    () => dedupeByKey((q.data?.pages ?? []).flatMap((p) => p.items)),
    [q.data]
  );
  return { ...q, data };
}

/**
 * The show rail. Same two branches; the search branch is Elasticsearch-backed.
 *
 * A selected category pulls a HUNDRED-row pool rather than twelve, then filters
 * it down. That is not an optimisation, it is what makes the filter real: the
 * endpoint's `category` param only reaches its search branch, so on the plain
 * list branch it is ignored (verified against prod), and filtering twelve rows
 * would hand the fan an arbitrary subset of page one.
 */
export function useShowRail(tab: RailTab, query: string, domain: string | null = null) {
  const trimmed = query.trim();
  const searching = trimmed.length >= MIN_QUERY;
  // A domain-filtered default rail is one pool request, not pages; a SEARCH
  // stays paginated even with a pill on, since its rows can carry categories.
  const pooled = !searching && domain !== null;

  const q = useInfiniteQuery({
    queryKey: nominateKeys.shows(tab, searching ? trimmed : "", domain),
    initialPageParam: 1,
    queryFn: async ({ pageParam }): Promise<RailPage<LiveShow>> => {
      const page = pageParam as number;
      const url = searching
        ? showSearchUrl(trimmed, page)
        : showDefaultsUrl(tab, page, pooled ? CATEGORY_POOL_SIZE : RAIL_PAGE_SIZE);
      const payload = await getJson(url, "shows");
      const data = unwrap<{ podcasts?: PodcastRow[] }>(payload, "shows");
      const raw = data.podcasts ?? [];
      const shows = raw
        .map(podcastToShow)
        .filter((s): s is LiveShow => s !== null)
        // Filter BEFORE truncating, or the pool was pulled for nothing.
        .filter((s) => matchesDomain(s, domain));
      return { items: pooled ? shows.slice(0, RAIL_PAGE_SIZE) : shows, rawCount: raw.length };
    },
    getNextPageParam: (lastPage, allPages) =>
      pooled ? undefined : nextRailPage(lastPage, allPages),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    placeholderData: (previous) => previous,
  });

  useRailEndBridge("show", q);

  const data = useMemo(
    () => dedupeByKey((q.data?.pages ?? []).flatMap((p) => p.items)),
    [q.data]
  );
  return { ...q, data };
}

/**
 * Whether the chosen pairing already exists, and at what count.
 *
 * Both PairStage and NominateFlow need this answer, and both call this hook:
 * TanStack dedupes on the key, so it is one request, and the two surfaces
 * cannot disagree about the same pair the way two independent lookups could.
 *
 * Disabled until the pair is complete AND the show carries its UUID — the
 * lookup is scoped by podcast id, and a show reached through a path that did
 * not supply one has nothing to scope by.
 */
export function usePairStatus(speaker: LiveSpeaker | null, show: LiveShow | null) {
  /*
   * A web pick is answerable WITHOUT a request. Someone reached through web
   * search has no profile in our database, so no nomination can exist for them,
   * and there is no identifier to scope a lookup by anyway. Answering locally
   * keeps the payoff instant and correct instead of leaving it stuck on
   * "checking" forever.
   */
  const isWeb = Boolean(speaker && isWebSpeaker(speaker));
  const enabled = Boolean(speaker && show?.id) && !isWeb;

  return useQuery<PairStatus>({
    queryKey: nominateKeys.pair(speaker?.key ?? "", show?.slug ?? ""),
    enabled,
    queryFn: async () => {
      const payload = await getJson(pairStatusUrl(show!.id!, speaker!), "this nomination");
      const data = unwrap<{ nominations?: unknown[] }>(payload, "this nomination");
      const rows = pairRowFor(
        (data.nominations ?? []) as { slug?: string | null; votes_count?: number | null }[],
        speaker!
      );
      const href = rows.length
        ? `/podcasts/${show!.slug}/guests/${speaker!.slug ?? speaker!.handle ?? ""}`
        : null;
      return pairStatusFrom(rows, href);
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    /*
     * No retry. The payoff has an explicit "we could not check" state, and
     * showing it promptly is better than three silent retries during which the
     * card either says nothing or, worse, guesses.
     */
    retry: false,
  });
}

/**
 * The pair's status as the payoff should read it: the query's data when there
 * is a query, a known-empty answer for a web pick, and null while unknown.
 *
 * null is load-bearing. It means "not checked" — pending, disabled or failed —
 * and payoffFromStatus renders that as its own sentence rather than as
 * "nobody has asked for this one yet", which would be a claim about a
 * nomination that might have thousands of votes.
 */
export function resolvedPairStatus(
  speaker: LiveSpeaker | null,
  show: LiveShow | null,
  query: { data?: PairStatus; isPending: boolean; isError: boolean }
): PairStatus | null {
  if (!speaker || !show) return null;
  if (isWebSpeaker(speaker)) return { exists: false, votes: 0, href: null };
  if (query.isError) return null;
  return query.data ?? null;
}

/** Stable across renders, so a loading list cannot churn downstream memos. */
const NO_CATALYSTS: TagCatalyst[] = [];

/**
 * Ask the server to research catalysts for this pairing, once per pairing per flow.
 * Returns the moment research started (for polling), or null when nothing is running.
 * Best-effort by design: a failure means no new pills, never a broken share step.
 */
export function useCatalystResearch(
  speaker: LiveSpeaker | null,
  show: LiveShow | null,
  trigger: boolean,
): number | null {
  const isWeb = Boolean(speaker && isWebSpeaker(speaker));
  return useCatalystResearchAt(speaker && show?.id && !isWeb ? catalystResearchUrl(show.id, speaker) : null, trigger);
}

/** useCatalystResearch by URL, for surfaces that know a nomination by its ids (Spin, Swipe). */
export function useCatalystResearchAt(url: string | null, trigger: boolean): number | null {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const firedFor = useRef<string | null>(null);
  const { mutate } = useMutation({
    mutationFn: async (target: string) => {
      const res = await fetch(target, { method: "POST" });
      const body = await res.json().catch(() => null);
      return unwrap<{ status: CatalystResearchTriggerStatus }>(body, "catalyst research");
    },
    onSuccess: (data) => {
      if (data.status === "claimed" || data.status === "running") setStartedAt(Date.now());
    },
  });

  useEffect(() => {
    if (!trigger || !url || firedFor.current === url) return;
    firedFor.current = url;
    setStartedAt(null);
    mutate(url);
  }, [trigger, url, mutate]);

  // Stop polling after the window even if the run never reports back.
  useEffect(() => {
    if (startedAt === null) return;
    const t = setTimeout(() => setStartedAt(null), CATALYST_RESEARCH_POLL_WINDOW_MS);
    return () => clearTimeout(t);
  }, [startedAt]);

  return startedAt;
}

/** Re-read catalysts every few seconds while research runs; never otherwise. A null
 *  status (the claim just landed, the run row not read yet) counts as running. */
export function catalystsRefetchInterval(polling: boolean, researchStatus: string | null): number | false {
  return polling && (researchStatus ?? "running") === "running" ? CATALYST_RESEARCH_POLL_INTERVAL_MS : false;
}

export interface NominationCatalystsState {
  catalysts: TagCatalyst[];
  /** Research is running for this pairing: show the placeholder row. */
  researching: boolean;
}

/**
 * The nomination's taggable catalysts. While research runs (researchStartedAt set) it
 * re-reads every 5 seconds until the server reports the run finished or the window ends.
 */
export function useNominationCatalysts(
  speaker: LiveSpeaker | null,
  show: LiveShow | null,
  researchStartedAt: number | null = null,
): NominationCatalystsState {
  const isWeb = Boolean(speaker && isWebSpeaker(speaker));
  return useCatalystsAt(speaker && show?.id && !isWeb ? catalystsUrl(show.id, speaker) : null, researchStartedAt);
}

/** useNominationCatalysts by URL, for surfaces that know a nomination by its ids (Spin, Swipe). */
export function useCatalystsAt(url: string | null, researchStartedAt: number | null = null): NominationCatalystsState {
  const polling = researchStartedAt !== null;

  const query = useQuery<{ catalysts: TagCatalyst[]; researchStatus: string | null }>({
    queryKey: ["nominate", "catalysts", url ?? ""] as const,
    enabled: Boolean(url),
    queryFn: async () => {
      const payload = await getJson(url!, "key catalysts");
      const data = unwrap<{ catalysts?: CatalystRow[]; research_status?: string | null }>(payload, "key catalysts");
      return { catalysts: taggableCatalysts(data.catalysts ?? []), researchStatus: data.research_status ?? null };
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    refetchInterval: (q) => catalystsRefetchInterval(polling, q.state.data?.researchStatus ?? null),
  });

  const status = query.data?.researchStatus ?? null;
  const catalysts = query.data?.catalysts ?? NO_CATALYSTS;
  const researching = polling && (status === "running" || status === null);
  return useMemo(() => ({ catalysts, researching }), [catalysts, researching]);
}

/** Stable across renders, so a loading list cannot churn downstream memos. */
const NO_CUSTOM_CARDS: NominationCustomCard[] = [];

/**
 * The nomination's own curated share cards, for the rally deck.
 *
 * Fetched at the FLOW level for the same reason the catalysts are: the flow
 * owns every route into the rally step, so one query here covers them all and
 * the cards are already cached by the time the step mounts. A web pick is
 * answered locally — no nomination exists for a person not in the database,
 * so there is nothing uploaded against it to ask about.
 *
 * Every failure mode collapses to an empty list on purpose: these cards are
 * an addition to the deck's five tone templates, never a replacement, so a
 * failed read leaves the fan with exactly what the deck already offered.
 */
export function useNominationCustomCards(
  speaker: LiveSpeaker | null,
  show: LiveShow | null
): NominationCustomCard[] {
  const isWeb = Boolean(speaker && isWebSpeaker(speaker));
  const url = speaker && show?.id ? customCardsUrl(show.id, speaker) : null;
  const enabled = Boolean(url) && !isWeb;

  const query = useQuery<NominationCustomCard[]>({
    queryKey: nominateKeys.customCards(speaker?.key ?? "", show?.slug ?? ""),
    enabled,
    queryFn: async () => {
      const payload = await getJson(url!, "this nomination's share cards");
      return nominationCustomCards(unwrap<CustomCardRow[]>(payload, "this nomination's share cards"));
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  return query.data ?? NO_CUSTOM_CARDS;
}

/** The next-up deck: real open nominations adjacent to the pair just built. */
export function useRecommendations(speaker: LiveSpeaker | null, show: LiveShow | null) {
  const enabled = Boolean(speaker && show?.id && speaker && !isWebSpeaker(speaker));

  return useQuery<LiveRecommendation[]>({
    queryKey: nominateKeys.recommendations(speaker?.key ?? "", show?.slug ?? ""),
    enabled,
    queryFn: async () => {
      const payload = await getJson(recommendationsUrl(speaker!, show!), "recommendations");
      const data = unwrap<{ nominations?: NominationSearchRow[] }>(payload, "recommendations");
      return recommendationsFromRows(data.nominations ?? [], speaker!, show!);
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

/**
 * Resolve a pre-seeded pair from URL params against live data.
 *
 * Exact lookups rather than searches, because a link carries an IDENTIFIER and
 * not a query: /api/v2/profiles/[username] resolves username, x_handle OR slug,
 * and /api/v2/podcasts?slug= is exact. A search would happily return a
 * near-miss, and seeding the flow with the wrong person is worse than seeding
 * it with nobody.
 *
 * A miss resolves to null, never an error: a stale share link should open the
 * flow EMPTY on that side, which a fan can recover from, rather than an error
 * page. So both queries swallow their failure into null and `retry: false`
 * keeps that fast.
 */
export function useSeed(speakerParam: string | null, showParam: string | null) {
  const wantSpeaker = (speakerParam ?? "").trim().replace(/^@/, "");
  const wantShow = (showParam ?? "").trim();

  const speakerQuery = useQuery<LiveSpeaker | null>({
    queryKey: ["nominate", "seed", "speaker", wantSpeaker],
    enabled: wantSpeaker.length > 0,
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      try {
        const payload = await getJson(
          `/api/v2/profiles/${encodeURIComponent(wantSpeaker)}`,
          "that speaker"
        );
        const data = unwrap<ProfileRow | { profile?: ProfileRow }>(payload, "that speaker");
        const row = (data as { profile?: ProfileRow }).profile ?? (data as ProfileRow);
        return profileToSpeaker(row);
      } catch {
        return null;
      }
    },
  });

  const showQuery = useQuery<LiveShow | null>({
    queryKey: ["nominate", "seed", "show", wantShow],
    enabled: wantShow.length > 0,
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      try {
        const payload = await getJson(
          `/api/v2/podcasts?slug=${encodeURIComponent(wantShow)}`,
          "that show"
        );
        const data = unwrap<{ podcast?: PodcastRow }>(payload, "that show");
        return data.podcast ? podcastToShow(data.podcast) : null;
      } catch {
        return null;
      }
    },
  });

  return {
    speaker: speakerQuery.data ?? null,
    show: showQuery.data ?? null,
    /** True while either side is still resolving, so the flow can wait to mount. */
    isPending:
      (wantSpeaker.length > 0 && speakerQuery.isPending) ||
      (wantShow.length > 0 && showQuery.isPending),
  };
}
