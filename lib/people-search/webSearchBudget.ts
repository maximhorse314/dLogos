// lib/people-search/webSearchBudget.ts
//
// The per-session web-search budget, shared by every surface that fires the
// web-people search (the nominate pair stage, the engage picker, the Cmd+K
// overlay), so one fan gets ten searches in a session, not ten per surface.
//
// This is the UI's guard, not the spam defence: it lives in the browser, so a
// script calling GET /api/v2/search/web-people directly never sees it. The
// server bounds that caller by IP (15/min, the per-caller daily allowance) and
// by the global daily cap. What this adds is that a fan clicking around can't
// run up searches without noticing, and hears why the lane went quiet.
//
// "Session" is the tab session (sessionStorage): it survives a reload and
// clears when the tab closes. Storage can be unavailable (private windows,
// blocked site data), and then the budget simply isn't enforced here; the
// server limits still hold.

export const WEB_SEARCH_SESSION_LIMIT = 10;

const KEY = "dlogos_web_searches_this_session";

/** User-facing line for a surface whose search was held back by the budget. */
export const WEB_SEARCH_LIMIT_MESSAGE =
  "You've used this session's 10 web searches. Pick someone from dLogos, or search again later.";

export function webSearchesUsed(): number {
  try {
    const n = Number(window.sessionStorage.getItem(KEY));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function hasWebSearchBudget(): boolean {
  return webSearchesUsed() < WEB_SEARCH_SESSION_LIMIT;
}

/** Record one search that is actually being sent to the network. */
export function spendWebSearch(): void {
  try {
    window.sessionStorage.setItem(KEY, String(webSearchesUsed() + 1));
  } catch {
    // Storage unavailable: nothing to record, and nothing to block on.
  }
}
