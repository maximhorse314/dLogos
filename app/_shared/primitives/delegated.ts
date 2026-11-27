import type { SharePlatform, ShareTarget } from "@/hooks/useShare";
import type { SidebarFavoritePatch } from "../islands/viewer/keptViewer";

/**
 * Typed builders for the `data-*` attributes a page's `ActionHost` listens for.
 * Spread them onto plain server-rendered `<button>`/`<a>` elements:
 *
 *   <button {...share("x", spec)} className="…">…</button>
 *   <button {...action("topic-upvote", { topicId, voted: "false" })}>▲</button>
 *   <button {...dialog("video", { playbackId })}>▶</button>
 *
 * The button itself never hydrates; one listener handles them all. A control that
 * enters the nominate flow is not one of these: it is a link (`SiteLink` to the
 * page's flow href), so a tap shows the shell's pending bar.
 *
 * `action` and `dialog` take any string here — the names a page's ActionHost
 * actually handles are the page's own; each route narrows them in a thin
 * `primitives/delegated.ts` wrapper so a typo is a type error there.
 */

export interface ShareSpec {
  url: string;
  text?: string;
  title?: string;
  target: ShareTarget;
  surface: string;
  /** Extra event props for the `share_v1:*` capture (e.g. the hero slide slot). */
  extra?: Record<string, unknown>;
}

export function share(platform: SharePlatform, spec: ShareSpec, toastOnCopy?: string) {
  return {
    "data-share": platform,
    "data-share-spec": JSON.stringify(spec),
    ...(toastOnCopy ? { "data-share-toast": toastOnCopy } : {}),
  } as Record<string, string>;
}

function dataAttrs(prefix: "data-action" | "data-dialog", name: string, payload: Record<string, string | null | undefined>) {
  const attrs: Record<string, string> = { [prefix]: name };
  for (const [key, value] of Object.entries(payload)) {
    if (value != null) attrs[`data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`] = value;
  }
  return attrs;
}

/** `payload` keys become `data-*` attributes (camelCase → the element's
 *  `dataset` keys the action reads). */
export function action(name: string, payload: Record<string, string | null | undefined> = {}) {
  return dataAttrs("data-action", name, payload);
}

/**
 * Beside a favourite star's `action(...)`: what the sidebar shows once the toggle lands, applied at
 * once by the click host (the browser tier, `ViewerProvider`) and reconciled when the write settles.
 * `favorited` is the state the click asks for; `item` is the row an add draws (as the sidebar's own
 * read builds it, `lib/viewer/favorites.ts`).
 */
export function sidebarFavorite(patch: SidebarFavoritePatch) {
  return { "data-sidebar-favorite": JSON.stringify(patch) } as Record<string, string>;
}

export function dialog(name: string, payload: Record<string, string | null | undefined> = {}) {
  return dataAttrs("data-dialog", name, payload);
}

/**
 * A control inside a `SwapRegion` (`islands/SwapRegion.tsx`): asks the section's
 * Server Action for the body in `state`. `group` makes it one of a set of tabs
 * (active/inactive flips on click); `kind: "more"` dims the list instead of
 * showing the skeleton; `href` is the shareable URL of that state.
 */
export function swap(
  state: Record<string, string | number>,
  opts: {
    group?: string;
    active?: boolean;
    kind?: "replace" | "more";
    href?: string;
    /** A collapse control (Show less): once the shorter body is in, scroll back to the section's heading. */
    scroll?: boolean;
  } = {},
) {
  return {
    "data-swap": JSON.stringify(state),
    ...(opts.group ? { "data-swap-group": opts.group, "data-state": opts.active ? "active" : "inactive" } : {}),
    ...(opts.kind === "more" ? { "data-swap-kind": "more" } : {}),
    ...(opts.href ? { "data-swap-href": opts.href } : {}),
    ...(opts.scroll ? { "data-swap-scroll": "" } : {}),
  } as Record<string, string>;
}

/** Marks a swap body with the state it renders (put it on one element of the
 *  body), so `SwapRegion` can keep it and show it again without a request. */
export function swapCurrent(state: Record<string, string | number>) {
  return { "data-swap-current": JSON.stringify(state) };
}

/** How far below the viewport top content is covered: the shell's fixed top bar
 *  (`--shell-top`) + the page's section nav when it is pinned at the top (md+). */
function pinnedTopInset(): number {
  const shellTop = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--shell-top")) || 0;
  const nav = document.querySelector<HTMLElement>("[data-nav-scroller]")?.closest<HTMLElement>("[class*='md:sticky']");
  return shellTop + (nav && getComputedStyle(nav).position === "sticky" ? nav.offsetHeight : 0);
}

/**
 * Scroll so `el`'s top edge sits right under the pinned bars — the previous
 * section (and its pinned heading) fully out of view. Smooth unless the reader
 * prefers reduced motion. `gap` leaves room above a card.
 */
export function scrollToTopOf(el: HTMLElement, gap = 0) {
  const behavior: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  const offset = () => el.getBoundingClientRect().top - pinnedTopInset() - gap;
  window.scrollTo({ top: window.scrollY + offset(), behavior });
  // Content above can still settle while the scroll runs (a pinned heading
  // releasing its spacer, images sizing): once it stops, nudge the rest of the
  // way so the section still lands exactly under the bars.
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    window.removeEventListener("scrollend", settle);
    const rest = offset();
    if (Math.abs(rest) > 2) window.scrollBy({ top: rest, behavior });
  };
  window.addEventListener("scrollend", settle, { once: true });
  window.setTimeout(settle, 900);
}

/**
 * After a list collapses (Show less), bring it back into view when the collapse
 * left the reader below its start: a card (`[data-scroll-anchor]`) or else the
 * section's heading.
 */
export function scrollBackTo(from: Element) {
  const card = from.closest("[data-scroll-anchor]");
  const target = card ?? from.closest("[data-section-ref-key]");
  if (!(target instanceof HTMLElement)) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (target.getBoundingClientRect().top >= pinnedTopInset()) return;
      scrollToTopOf(target, card ? 16 : 0);
    }),
  );
}

/** A tracked link (`islands/BrowsePageEffects.tsx` fires `landing.ctaClicked`
 *  for it): the action, the surface and extra event props. */
export function tracked(action: string, surface: string, props?: Record<string, unknown>) {
  return {
    "data-track-action": action,
    "data-track-surface": surface,
    ...(props ? { "data-track-props": JSON.stringify(props) } : {}),
  } as Record<string, string>;
}
