/**
 * WHICH CARD A SHARE LINK UNFURLS TO: the link carries the card on screen (`?t=`) only once its
 * image exists, so a link never names a file that is not there yet (X keeps a link's preview for
 * days). The share carousel says when that is (`ShownSlide.ready`); an uploaded card carries `c{slot}`.
 */

/**
 * The share link, with the fan's own card selected.
 *
 * Appended rather than replaced, and never twice: the url already carries `?ref=`
 * from `withInviteRef`, and a second `?t=` would leave the page reading whichever
 * one its query parser happened to pick.
 */
export function withCardParam(url: string, param: string | null): string {
  if (!url || !param) return url;
  if (/[?&]t=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}t=${encodeURIComponent(param)}`;
}
