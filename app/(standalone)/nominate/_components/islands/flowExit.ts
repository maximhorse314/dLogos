import type { MouseEvent } from "react";
import { exitHref, parseFlowUrl, routeStepOf, type FlowUrlState } from "../../_lib/state";

/*
 * LEAVING THE FLOW BACK THROUGH HISTORY (docs/routes/nominate.md, pillar 11).
 *
 * An exit to the caller (`back`) steps back through history when the caller's page needs no
 * update: Next keeps it hidden in `<Activity>` and shows it again as the fan left it, at once.
 * It does only when the entry it lands on IS the caller's page, read from the Navigation API:
 * every entry from here back to it is a flow step of this document, and the one before them
 * is `back` in this document. A new tab, a deep or external link or an OAuth round trip puts
 * another document (or nothing) there, so the exit navigates to `back` as before; so does a
 * browser without the API. After a reload Chrome still reports the earlier entries as this
 * document's, so the exit steps back, and Next fetches the caller afresh (its router cache
 * went with the reload): the same page a navigation would show.
 *
 * "Needs no update": the caller's entry is newer than the flow's last write in this document.
 * Each write chokepoint calls `noteFlowWrite` once its Server Action answers success, which
 * marks every entry then in history as showing the state before it. A sign-in completed in the
 * flow counts as a write (the caller's page shows the fan signed out). `ret=` overrides it:
 * `history` ignores the writes, `reload` always navigates. A sign-up owed onboarding
 * (`?auth=`) always navigates: the page must open it.
 */

type Entry = { key: string; url: string | null; index: number; sameDocument: boolean };
type Navigation = { currentEntry: Entry | null; entries(): Entry[] };

function navigation(): Navigation | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { navigation?: Navigation }).navigation ?? null;
}

/** Keys of the history entries that existed when the flow last wrote: their pages show the state before it. */
const beforeWrite = new Set<string>();

/** A write (vote, words, pledge, boost, catalyst, a sign-in) landed: no entry in history now shows it. */
export function noteFlowWrite(): void {
  for (const entry of navigation()?.entries() ?? []) beforeWrite.add(entry.key);
}

function isFlowStep(entry: Entry | undefined): boolean {
  return Boolean(entry?.sameDocument && entry.url && routeStepOf(new URL(entry.url).pathname));
}

/** The entry's page is `back`: its path, and its query when `back` names one. */
function isBack(entry: Entry, back: string): boolean {
  if (!entry.sameDocument || !entry.url) return false;
  const at = new URL(entry.url);
  const to = new URL(back, at.origin);
  return at.pathname === to.pathname && (to.search === "" || at.search === to.search);
}

/** How many entries back leaving for `href` lands on the caller's page as it was, or 0 to navigate. */
export function stepsBackTo(href: string, state: FlowUrlState): number {
  if (!state.back || state.ret === "reload" || state.auth || href !== exitHref(state, state.back)) return 0;
  const nav = navigation();
  const current = nav?.currentEntry;
  if (!nav || !current) return 0;
  const entries = nav.entries();
  let i = current.index;
  while (i >= 0 && isFlowStep(entries[i])) i--;
  const caller = entries[i];
  if (i === current.index || !caller || !isBack(caller, state.back)) return 0;
  if (state.ret !== "history" && beforeWrite.has(caller.key)) return 0;
  return current.index - i;
}

/** Leaves for `href` back through history when it can; false when the caller must navigate to it. */
export function leaveByHistory(href: string): boolean {
  const steps = stepsBackTo(href, parseFlowUrl(new URLSearchParams(window.location.search)));
  if (!steps) return false;
  window.history.go(-steps);
  return true;
}

/** An exit link's click: a plain left click goes back through history when it can; any other click follows `href`. */
export function onExitClick(e: MouseEvent<HTMLAnchorElement>, href: string): void {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (leaveByHistory(href)) e.preventDefault();
}
