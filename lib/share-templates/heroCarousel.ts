/**
 * Pure helpers for the guest-page hero share carousel.
 * `hero_order` semantics: NULL = not in carousel; 1,2,3… = carousel position;
 * position 1 is the page's default SEO/OG image.
 */

export interface HeroOrderable {
  slot: number;
  hero_order: number | null;
}

/** Rows that are in the carousel, sorted by position ascending. */
export function selectCarouselTemplates<T extends HeroOrderable>(rows: T[]): T[] {
  return rows
    .filter((r) => r.hero_order != null)
    .sort((a, b) => (a.hero_order as number) - (b.hero_order as number));
}

/** Map every slot (1..9) to its 1-based carousel position, or null if not listed. */
export function buildHeroOrderMap(order: number[]): Record<number, number | null> {
  const map: Record<number, number | null> = {};
  for (let s = 1; s <= 9; s++) map[s] = null;
  order.forEach((slot, i) => {
    if (Number.isInteger(slot) && slot >= 1 && slot <= 9) map[slot] = i + 1;
  });
  return map;
}

/** Per-slide share URL: always ?t=c{slot}; adds ?ref only when a code is present. */
export function buildSlideShareUrl(
  origin: string,
  slug: string,
  xHandle: string,
  slot: number,
  refCode?: string | null,
): string {
  const handle = xHandle.replace(/^@/, "").toLowerCase();
  const params = new URLSearchParams();
  params.set("t", `c${slot}`);
  if (refCode) params.set("ref", refCode);
  return `${origin}/podcasts/${slug}/guests/${handle}?${params.toString()}`;
}

/** Move an item up/down within an order array; no-op at the boundaries. */
export function moveInOrder(order: number[], index: number, dir: "up" | "down"): number[] {
  const next = [...order];
  const target = dir === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
