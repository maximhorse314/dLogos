import { useEffect, useRef, useState } from "react";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";
import {
  WEB_SEARCH_LIMIT_MESSAGE,
  hasWebSearchBudget,
  spendWebSearch,
} from "@/lib/people-search/webSearchBudget";

/**
 * "From the web" — the people search the production engage modal runs when a
 * fan looks for someone dLogos has never heard of, brought onto this stage.
 *
 * WHY THIS IS NOT `hooks/queries/useWebPeopleSearch.ts`, which is the one that
 * serves the real modal:
 *
 * 1. This page renders BARE through `getLayout`, and `pages/_app.tsx` returns
 *    such pages with no providers at all (`_app.tsx:276`). The production hook
 *    is a TanStack `useQuery`, so it would throw "No QueryClient set" here.
 * 2. That hook fires `web_people_search:performed` into PostHog, and its
 *    `surface` union only knows the two real surfaces. A prototype reporting
 *    itself as `engage_picker` would put fake searches in the production
 *    funnel under a real surface's name.
 *
 * So this reads the same public endpoint and nothing else. The RELEVANCE GATE
 * is not reimplemented: `hasCloseLocalMatch` is imported from the production
 * module, so both surfaces decide "is this person already on dLogos?" with one
 * rule rather than two that can drift.
 *
 * SEARCHING is read-only; CREATING is not, and the difference is now explicit.
 * Browsing results writes nothing. TAPPING one is the fan choosing that person,
 * and the real `profiles` row is minted right then by
 * `POST /api/v2/profiles/from-web-search` (PairStage's `pickWebPerson` ->
 * commit.ts `ensureProfile`), so the pairing is votable before the fan votes.
 *
 * The `search_id` is carried through for exactly that call: the creation
 * endpoint takes a (search_id, person_key) pair and re-reads the cached result
 * server-side rather than trusting a client-supplied person.
 */

/** Matches the production hook's normalizer so the server cache is shared. */
function normalizeQuery(q: string): string {
  return q.toLowerCase().trim().replace(/^@/, "").replace(/\s+/g, " ");
}

/** Production's own floor: below this a query is too vague to be worth an LLM call. */
export const WEB_MIN_QUERY = 4;

export interface WebSearchState {
  people: CachedWebPerson[];
  /**
   * The cached search this result set came from, which the creation endpoint
   * requires. Empty when the search was not cached (an empty result set is
   * deliberately not cached), in which case a pick cannot be created and the
   * commit says so rather than failing opaquely.
   */
  searchId: string;
  /** A request is in flight and there is nothing to show yet. */
  loading: boolean;
  /** A search completed for the current query, whatever it returned. */
  searched: boolean;
  /** The search did not run: the request failed or the route refused it. */
  failed: boolean;
  /** Held back by the session budget; nothing was sent. */
  limited: boolean;
  /** User-facing line for a failed or held-back search. The route's own
   *  `message` when it sent one (its cap and rate-limit refusals say what the
   *  fan can do), else a plain fallback. */
  notice: string | null;
}

const IDLE: WebSearchState = {
  people: [],
  loading: false,
  searched: false,
  searchId: "",
  failed: false,
  limited: false,
  notice: null,
};

const FAILED_NOTICE = "Couldn't search the web right now.";

/**
 * Idle time before a search is sent. The Cmd+K overlay's rule
 * (components/SearchOverlay.tsx), so a name typed at an ordinary pace costs one
 * search instead of one per pause ("eric", "erich", "erich n"). With a
 * ten-search session budget the difference is the whole budget.
 */
export const WEB_IDLE_MS = 1200;

/**
 * Non-empty results already fetched in this page's lifetime, keyed by the
 * normalized query. Retyping a name already searched shows it again without a
 * request, so it costs the fan nothing from the budget. Empty results are not
 * kept, matching the server, which does not cache them either: an empty answer
 * can be a transient model miss.
 */
const sessionResults = new Map<string, WebSearchState>();

/**
 * Debounced, abortable web-people search.
 *
 * A superseded request is aborted rather than left to land: the call takes
 * 7-10s, so without this a fan who keeps typing gets an earlier query's people
 * dropped on top of a later query's results.
 *
 * A failure says so ("Couldn't search the web right now."), never "nobody
 * found": when the provider was down, an outage read as an empty web, which
 * hid the outage and told the fan the person does not exist. It stays one
 * quiet line in the lane, so it still cannot make the rail look broken.
 */
export function useWebPeople(
  query: string,
  enabled: boolean,
  debounceMs = WEB_IDLE_MS,
): WebSearchState {
  const [state, setState] = useState<WebSearchState>(IDLE);
  const abort = useRef<AbortController>(undefined);

  const normalized = normalizeQuery(query);
  const live = enabled && normalized.length >= WEB_MIN_QUERY;

  useEffect(() => {
    abort.current?.abort();
    if (!live) {
      setState(IDLE);
      return;
    }

    const remembered = sessionResults.get(normalized);
    if (remembered) {
      setState(remembered);
      return;
    }

    const limited: WebSearchState = {
      ...IDLE,
      searched: true,
      limited: true,
      notice: WEB_SEARCH_LIMIT_MESSAGE,
    };
    if (!hasWebSearchBudget()) {
      setState(limited);
      return;
    }

    setState({ ...IDLE, loading: true });
    const controller = new AbortController();
    abort.current = controller;

    const timer = window.setTimeout(async () => {
      // Re-checked at send time: another surface may have spent the last
      // search while this one was waiting out its idle time.
      if (!hasWebSearchBudget()) {
        setState(limited);
        return;
      }
      spendWebSearch();
      try {
        const res = await fetch(
          `/api/v2/search/web-people?q=${encodeURIComponent(normalized)}`,
          { signal: controller.signal }
        );
        const body = await res.json();
        if (!res.ok || !body?.success) {
          const notice =
            typeof body?.message === "string" && body.message ? body.message : FAILED_NOTICE;
          setState({ ...IDLE, searched: true, failed: true, notice });
          return;
        }
        const people: CachedWebPerson[] = Array.isArray(body?.data?.people) ? body.data.people : [];
        const searchId = typeof body?.data?.search_id === "string" ? body.data.search_id : "";
        const next: WebSearchState = { ...IDLE, people, searched: true, searchId };
        if (people.length > 0) sessionResults.set(normalized, next);
        setState(next);
      } catch (e) {
        // An abort is a superseded query, not a failure: the next effect run
        // already owns the state, so leave it alone.
        if ((e as Error)?.name === "AbortError") return;
        setState({ ...IDLE, searched: true, failed: true, notice: FAILED_NOTICE });
      }
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalized, live, debounceMs]);

  return state;
}
