import { useSyncExternalStore } from "react";

/**
 * Whether a nominate flow is open anywhere on the page.
 *
 * Every flow (the landing hero, the Nav's "Start a nomination", a card's vote,
 * a page's own CTA) renders through `NominateModal`, which holds this while it
 * is open. Chrome that swaps on sign-in reads it through `useChromeAuthSignal`
 * and waits: email sign-in happens in place, and the flow finishes the vote
 * from memory once the fan is signed in, so tearing down the component that
 * owns the modal at that moment (the landing becoming the dashboard, the
 * delphi Nav becoming the TopNavbar) threw the fan out mid-flow.
 *
 * A counter, not a boolean: two flows can overlap for a frame while one closes
 * and another opens.
 */
let openCount = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Mark a flow open; call the returned function to release it (idempotent). */
export function retainOpenFlow(): () => void {
  openCount += 1;
  emit();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    openCount -= 1;
    emit();
  };
}

export function isNominateFlowOpen(): boolean {
  return openCount > 0;
}

/** False on the server: no flow is ever open in a server render. */
export function useNominateFlowOpen(): boolean {
  return useSyncExternalStore(subscribe, isNominateFlowOpen, () => false);
}
