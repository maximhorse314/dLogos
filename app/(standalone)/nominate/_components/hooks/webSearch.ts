import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";
import { searchWebPeopleAction } from "../../_lib/webPeopleActions";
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
 * Picking a web result still only makes a speaker in this tab's memory. The real
 * `profiles` row is minted at COMMIT — the moment the fan actually votes — by
 * `POST /api/v2/profiles/from-web-search` (see commit.ts). That ordering is the
 * point: browsing search results must never mint rows as a side effect of
 * looking, so the write waits until the fan commits to the pairing.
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

const LOADING: WebSearchState = { ...IDLE, loading: true };

const LIMITED: WebSearchState = {
  ...IDLE,
  searched: true,
  limited: true,
  notice: WEB_SEARCH_LIMIT_MESSAGE,
};

const FAILED_NOTICE = "Couldn't search the web right now.";

const noopSubscribe = () => () => {};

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
  const abort = useRef<AbortController>(undefined);

  const normalized = normalizeQuery(query);
  const live = enabled && normalized.length >= WEB_MIN_QUERY;

  // Browser state, read as this renders. The server (and hydration) render idle: nothing has run there.
  const onClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const remembered = useSyncExternalStore(noopSubscribe, () => sessionResults.get(normalized), () => undefined);
  const budget = useSyncExternalStore(noopSubscribe, hasWebSearchBudget, () => true);

  // What this query's search has answered. Another query (or idle time) starts over.
  const key = live ? `${debounceMs}:${normalized}` : null;
  const [answer, setAnswer] = useState<{ key: string; state: WebSearchState } | null>(null);
  if (answer && answer.key !== key) setAnswer(null);

  useEffect(() => {
    abort.current?.abort();
    // Nothing to send: idle, already found (shown again for free), or the session's searches are spent.
    if (!live || sessionResults.has(normalized) || !hasWebSearchBudget()) return;

    const show = (state: WebSearchState) => setAnswer({ key: `${debounceMs}:${normalized}`, state });
    // A superseded query's answer is dropped: the next effect run owns the state.
    const controller = new AbortController();
    abort.current = controller;

    const timer = window.setTimeout(async () => {
      // Re-checked at send time: another surface may have spent the last
      // search while this one was waiting out its idle time.
      if (!hasWebSearchBudget()) {
        show(LIMITED);
        return;
      }
      // Still loading once it is sent, even when this was the session's last search.
      show(LOADING);
      spendWebSearch();
      try {
        const body = await searchWebPeopleAction(normalized);
        if (controller.signal.aborted) return;
        if (!body.success || !body.data) {
          show({ ...IDLE, searched: true, failed: true, notice: body.message || FAILED_NOTICE });
          return;
        }
        const people: CachedWebPerson[] = body.data.people;
        const searchId = body.data.searchId;
        const next: WebSearchState = { ...IDLE, people, searched: true, searchId };
        if (people.length > 0) sessionResults.set(normalized, next);
        show(next);
      } catch {
        if (controller.signal.aborted) return;
        show({ ...IDLE, searched: true, failed: true, notice: FAILED_NOTICE });
      }
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalized, live, debounceMs]);

  if (!live || !onClient) return IDLE;
  if (answer?.key === key) return answer.state;
  return remembered ?? (budget ? LOADING : LIMITED);
}
