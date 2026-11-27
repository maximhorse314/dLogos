/**
 * Frozen prototype copy (CLAUDE.md rule 16: prototypes are not kept in sync). The upload route
 * this hook used is retired (share cards are drawn on the server only), so the prototype's link
 * never names a card: it is always the bare link.
 */

/** 8 hex chars from a card's content key: the same card always gets the same param. */
export function cardParam(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function useCardShareLink({ baseUrl }: { cardKey: string | null; dataUrl: string | null | undefined; podcastSlug: string | null | undefined; nomineeSlug: string | null | undefined; baseUrl: string; live: boolean }): string {
  return baseUrl;
}
