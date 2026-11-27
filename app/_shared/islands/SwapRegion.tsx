"use client";

import { createContext, startTransition, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { scrollBackTo } from "../primitives/delegated";

type SwapKind = "replace" | "more";

/** For islands inside a region (`SwapTabs`): swap to a state patch — merged
 *  into the body's current state (`data-swap-current`). */
const SwapContext = createContext<
  | ((patch: Record<string, unknown>, kind: SwapKind, href?: string) => Promise<boolean>)
  | null
>(null);
export const useSwap = () => useContext(SwapContext);

/**
 * THE ONE CLIENT PIECE BEHIND EVERY TABBED / PAGED LIST ON THE PAGE.
 *
 * A section body (its tab bar + the active panel) is a Server Component. It
 * renders on first load with only the active tab's first page, wrapped in this
 * region. Anything inside marked `data-swap="<state>"` asks the section's own
 * Server Action (passed in as `action`, already bound to the pair) for the body
 * in that state; the server renders it and it replaces the old one. So:
 *
 * - only the requested tab / page is ever read or sent — nothing preloaded,
 *   nothing sent twice;
 * - the rows have ONE implementation (server), used for first paint and swaps;
 * - the region itself knows nothing about any section.
 *
 * While a request runs, the root carries `data-loading="replace"` (a new tab:
 * the body shows its own skeleton via `group-data-[loading=replace]/swap:`
 * classes) or `"more"` (paging: the list dims). Tabs sharing `data-swap-group`
 * flip their `data-state` to active/inactive on click, so the tab bar answers
 * immediately. `data-swap-href` is the new state's param patch (`paramPatch`),
 * applied to the live URL with `replaceState` — so a reload or `router.refresh()`
 * renders the same state.
 * A `<select data-swap-select>` swaps on change, using the chosen value as the state.
 *
 * Every body the fan has seen is kept, keyed by its state (the body marks its
 * own with `data-swap-current`, see `swapCurrent`): going back to a tab or
 * sort shows it instantly, with no request. A `router.refresh()` (fresh data
 * after a write) drops the kept bodies.
 */
/**
 * The live URL with a param patch applied (`paramPatch`: `supporters_tab=boosting&supporters_page=`,
 * empty = remove). Only the patched keys change — a body rendered inside a
 * Server Action doesn't know the page's other params (another section's tab),
 * so they're kept from the live URL.
 */
/** One key per state regardless of key order. */
function stateKey(state: string): string {
  try {
    const parsed = JSON.parse(state) as Record<string, unknown>;
    return JSON.stringify(
      Object.keys(parsed)
        .sort()
        .map((k) => [k, parsed[k]]),
    );
  } catch {
    return state;
  }
}

export function mergeSectionParams(patch: string): string {
  const url = new URL(window.location.href);
  new URLSearchParams(patch).forEach((value, key) => {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  });
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The state a URL names for a region: `?<section>_<key>=` for each key (`?<key>=` without a
 *  section), digits as numbers. */
function urlStatePatch({ section, keys }: { section: string | null; keys: readonly string[] }): Record<string, unknown> {
  const query = new URLSearchParams(window.location.search);
  const patch: Record<string, unknown> = {};
  for (const key of keys) {
    const value = query.get(section ? `${section}_${key}` : key);
    if (value) patch[key] = /^\d+$/.test(value) ? Number(value) : value;
  }
  return patch;
}

export function SwapRegion({
  action,
  className,
  children,
  urlState,
  bus,
}: {
  action: (state: string) => Promise<React.ReactNode>;
  className?: string;
  children: React.ReactNode;
  /**
   * The region's URL params (`?<section>_<key>=`, or `?<key>=` with `section: null`). The server
   * rendered the default state (a cached section cannot read the query string); when the URL
   * names another one, it is applied on hydration through `action`, behind the body's skeleton
   * with the height locked (docs/playbooks/page.md §6).
   */
  urlState?: { section: string | null; keys: readonly string[] };
  /**
   * Controls outside the region (a toolbar): they dispatch `swap:<bus>` with `{ patch, href }`
   * (`emitSwap`), and the region announces each committed state as `swap:<bus>:state`.
   */
  bus?: string;
}) {
  const [content, setContent] = useState<React.ReactNode>(children);
  // A `router.refresh()` (after a vote, a suggestion, …) re-renders the page
  // with the URL's state — which `replaceState` below keeps current — and hands
  // down a fresh body; it replaces whatever was swapped in.
  const [shown, setShown] = useState(children);
  const seen = useRef(new Map<string, React.ReactNode>());
  const inflight = useRef(new Map<string, Promise<React.ReactNode>>());
  if (children !== shown) {
    setShown(children);
    setContent(children);
  }
  // …and the bodies kept from before it are dropped, in the same commit.
  useLayoutEffect(() => {
    seen.current = new Map();
  }, [shown]);
  const [loading, setLoading] = useState<SwapKind | null>(null);
  // While a new tab loads, the region keeps its current height (the skeleton
  // fills it) so nothing below jumps; released once the new body is in.
  const [lockedHeight, setLockedHeight] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const latest = useRef(0);

  // The server-rendered body is the first one kept, under the state it marks.
  useEffect(() => {
    const current = rootRef.current?.querySelector<HTMLElement>(
      "[data-swap-current]",
    )?.dataset.swapCurrent;
    if (current) seen.current.set(stateKey(current), shown);
  }, [shown]);

  const release = () => requestAnimationFrame(() => setLockedHeight(null));

  // Commit a body inside a transition: if it still has parts streaming in, React
  // keeps showing the current body (with its skeleton) instead of suspending to
  // the section's streaming fallback — no second skeleton.
  const scrollAfter = useRef(false);
  const commit = (next: React.ReactNode, href: string | undefined) => {
    // The height lock is released in the SAME commit as the new body — released
    // any earlier, the region would drop to the skeleton's height for a frame
    // and jump back (the "jumping" on tabs whose bodies differ in height).
    startTransition(() => {
      setContent(next);
      setLoading(null);
      setLockedHeight(null);
    });
    if (href) window.history.replaceState(window.history.state, "", mergeSectionParams(href));
  };

  // A swap that landed a body of a different height either (a) scrolls back to
  // reframe the section (Show less), or (b) — the common tab-switch case —
  // animates the region's height smoothly from old to new instead of an
  // instant snap (the "jumping" between tabs whose rows differ in height:
  // e.g. Topics vs Questions). Fires once per committed body, after paint.
  const lastHeight = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const next = el.scrollHeight;
    const prev = lastHeight.current;
    lastHeight.current = next;
    const doScroll = scrollAfter.current;
    scrollAfter.current = false;
    if (doScroll) {
      scrollBackTo(el);
      return;
    }
    if (prev === null || prev === next) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // `min-height` only animates a shrink (it's a no-op once content already
    // renders taller than it). A growing body — Show more, or a tab with more
    // rows — is already at its new (larger) natural height by the time this
    // effect runs, so the box needs an explicit `height` clamp (both ends)
    // to have anything to animate from.
    el.style.transition = "none";
    el.style.overflow = "hidden";
    el.style.height = `${prev}px`;
    void el.offsetHeight; // force a reflow so the browser sees the "prev" frame first
    el.style.transition = "height 240ms cubic-bezier(0.4,0,0.2,1)";
    const grow = () => {
      el.style.height = `${next}px`;
    };
    requestAnimationFrame(() => requestAnimationFrame(grow));
    const done = () => {
      el.style.transition = "";
      el.style.height = "";
      el.style.overflow = "";
      el.removeEventListener("transitionend", done);
    };
    el.addEventListener("transitionend", done);
    window.setTimeout(done, 320);
     
  }, [content]);

  /** Resolves true once the new body is in, false if it couldn't load. `fresh` skips the kept
   *  bodies. */
  const swap = async (
    state: string,
    kind: SwapKind,
    href: string | undefined,
    { fresh = false }: { fresh?: boolean } = {},
  ): Promise<boolean> => {
    const id = ++latest.current;
    const key = stateKey(state);
    const kept = fresh ? undefined : seen.current.get(key);
    if (kept !== undefined) {
      commit(kept, href);
      return true;
    }
    if (fresh) inflight.current.delete(key);
    setLoading(kind);
    if (kind === "replace" && rootRef.current) setLockedHeight(rootRef.current.offsetHeight);
    try {
      // One request per state, and its body is kept even if the fan has already
      // moved to another tab — so coming back is instant, never a second fetch.
      let request = inflight.current.get(key);
      if (!request) {
        request = action(state).then((body) => {
          seen.current.set(key, body);
          return body;
        });
        inflight.current.set(key, request);
        void request.finally(() => inflight.current.delete(key)).catch(() => {});
      }
      const next = await request;
      if (id !== latest.current) return true;
      commit(next, href);
      return true;
    } catch (error) {
      console.error("[app] section swap failed", error);
      if (id === latest.current) {
        setLoading(null);
        release();
      }
      const { toast } = await import("sonner");
      toast.error("Couldn't load that — please try again.");
      return false;
    }
  };

  const currentState = (): Record<string, unknown> => {
    try {
      return JSON.parse(rootRef.current?.querySelector<HTMLElement>("[data-swap-current]")?.dataset.swapCurrent ?? "{}");
    } catch {
      return {}; // No marker: a patch is the whole state.
    }
  };

  const swapPatch = (patch: Record<string, unknown>, kind: SwapKind, href?: string) =>
    swap(JSON.stringify({ ...currentState(), ...patch }), kind, href);

  // Controls outside the region swap it through the bus, and hear back the state it landed on.
  useEffect(() => {
    if (!bus) return undefined;
    const onSwap = (event: Event) => {
      const { patch, href, kind } = (event as CustomEvent<{ patch: Record<string, unknown>; href?: string; kind?: SwapKind }>).detail;
      void swapPatch(patch, kind ?? "replace", href);
    };
    window.addEventListener(`swap:${bus}`, onSwap);
    return () => window.removeEventListener(`swap:${bus}`, onSwap);
  });
  useEffect(() => {
    if (bus) window.dispatchEvent(new CustomEvent(`swap:${bus}:state`, { detail: currentState() }));
  }, [content, bus]);

  // Hydration: the URL's state, when it names another one than the server rendered. Once per mount.
  useEffect(() => {
    if (!urlState) return;
    const current = currentState();
    const patch = urlStatePatch(urlState);
    const named = Object.entries(patch).some(([key, value]) => String(current[key] ?? "") !== String(value));
    const next = JSON.stringify({ ...current, ...patch });
    if (named) void swap(next, "replace", undefined, { fresh: true });
    // Mount only: the server body's state and the URL are read once.
  }, []);

  return (
    <SwapContext.Provider value={swapPatch}>
      <div
        ref={rootRef}
        data-loading={loading ?? undefined}
        // No scroll anchoring inside a region: the browser must not re-anchor the
        // page to a node the swap removes (that read as a jump on tab changes).
        style={lockedHeight ? { minHeight: lockedHeight, overflowAnchor: "none" } : { overflowAnchor: "none" }}
        className={className ? `group/swap ${className}` : "group/swap"}
        onClick={(event) => {
          const el = (event.target as Element).closest<HTMLElement>(
            "[data-swap]",
          );
          if (
            !el ||
            !rootRef.current?.contains(el) ||
            el.dataset.state === "active"
          )
            return;
          event.preventDefault();
          const group = el.dataset.swapGroup;
          if (group) {
            rootRef.current
              .querySelectorAll<HTMLElement>(`[data-swap-group="${group}"]`)
              .forEach((tab) => {
                tab.dataset.state = tab === el ? "active" : "inactive";
              });
          }
          scrollAfter.current = el.hasAttribute("data-swap-scroll");
          void swap(
            el.dataset.swap!,
            el.dataset.swapKind === "more" ? "more" : "replace",
            el.dataset.swapHref,
          );
        }}
        onChange={(event) => {
          const select = event.target as Element as HTMLSelectElement;
          if (!select.matches?.("select[data-swap-select]")) return;
          const option = select.selectedOptions[0];
          void swap(select.value, "replace", option?.dataset.swapHref);
        }}
      >
        {content}
      </div>
    </SwapContext.Provider>
  );
}

/** Swap the region listening on `bus` to a state patch, from a control outside it. */
export function emitSwap(bus: string, patch: Record<string, unknown>, href?: string, kind?: SwapKind) {
  window.dispatchEvent(new CustomEvent(`swap:${bus}`, { detail: { patch, href, kind } }));
}
