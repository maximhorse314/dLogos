/**
 * THE FLOW'S PATH AND ITS WAY BACK (`back`, `ret`), with no imports: the shell's picker link
 * (`FlowLinkHere`, on every page) builds its href from this alone, and `state.ts` writes `back` and
 * `ret` through the same function, so the two hrefs cannot differ.
 */

/** The flow's own path: its first step. */
export const FLOW_PATH = "/nominate";

/** How an exit returns to `back` (`ret`): `history` steps back even after a write, `reload` always navigates. */
export const FLOW_RETURNS = ["history", "reload"] as const;
export type FlowReturn = (typeof FLOW_RETURNS)[number];

/**
 * A return path we will navigate to: same-site and path-only. Anything that
 * could leave the site — `//host`, `/\host`, a scheme, control characters — is
 * dropped, so `?back=` can never be an open redirect.
 */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value || value.length > 512) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  // Backslashes (browsers read "/\host" as "//host") and control characters.
  if (/[\\\u0000-\u001f]/.test(value)) return null;
  return value;
}

/** Writes `back`, and `ret` only beside it (it says how an exit returns there). */
export function writeReturn(q: URLSearchParams, back: string | null | undefined, ret: FlowReturn | null | undefined): void {
  if (!back) return;
  q.set("back", back);
  if (ret) q.set("ret", ret);
}

/** The picker with nothing picked, coming back to `returnTo` (the same URL `nominateFlowHref({ returnTo })` builds). */
export function pickerHref(returnTo: string | null): string {
  const q = new URLSearchParams();
  writeReturn(q, safeReturnPath(returnTo), null);
  const qs = q.toString();
  return qs ? `${FLOW_PATH}?${qs}` : FLOW_PATH;
}
