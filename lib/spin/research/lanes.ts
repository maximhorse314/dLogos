import { categoryDomainOf, normalizeCategorySlugs } from "../../../constants/categories";

/**
 * The seven lanes Spin's pool is built around. They are what a fan would call
 * a category ("sports", "comedy"), which the real registry cannot fully say:
 * it has no comedy slug and nothing for pop culture (its Entertainment domain
 * is only music and film). So each lane is defined here ONCE, backed by the
 * registry domains that exist, and comedy stands on the research tag alone.
 * The gap is logged in docs/tech-debt.md rather than papered over.
 */
export const SPIN_LANES = ["sports", "comedy", "tech", "business", "culture", "science", "politics"] as const;
export type SpinLane = (typeof SPIN_LANES)[number];

export const LANE_LABEL: Record<SpinLane, string> = {
  sports: "Sports",
  comedy: "Comedy",
  tech: "Tech",
  business: "Business",
  culture: "Culture",
  science: "Science",
  politics: "Politics",
};

/** Registry domains that mean a lane. Comedy has none. */
const DOMAIN_LANE: Record<string, SpinLane> = {
  Sports: "sports",
  Technology: "tech",
  Business: "business",
  Finance: "business",
  Science: "science",
  "Health & Longevity": "science",
  Politics: "politics",
  Entertainment: "culture",
  "History & Culture": "culture",
};

export function isSpinLane(value: unknown): value is SpinLane {
  return typeof value === "string" && (SPIN_LANES as readonly string[]).includes(value);
}

/** Keep only real lanes, in the canonical order, without repeats. */
export function cleanLanes(input: readonly unknown[] | null | undefined): SpinLane[] {
  const seen = new Set((input ?? []).filter(isSpinLane));
  return SPIN_LANES.filter((l) => seen.has(l));
}

/**
 * Podcast rows on dLogos often carry the feed's own category names ("business", "comedy") where registry
 * slugs belong. The registry normalizer drops those, so the plain ones that name a lane are read directly.
 */
const FEED_LANE: Record<string, SpinLane> = {
  sports: "sports",
  comedy: "comedy",
  technology: "tech",
  business: "business",
  science: "science",
  politics: "politics",
  government: "politics",
  "society & culture": "culture",
  "tv & film": "culture",
  arts: "culture",
  music: "culture",
  history: "culture",
};

/** The lanes a set of categories implies: registry slugs by their domain, plus plain feed names that name a lane. */
export function lanesForCategories(slugs: readonly string[]): SpinLane[] {
  const out = new Set<SpinLane>();
  for (const slug of normalizeCategorySlugs(slugs)) {
    const lane = DOMAIN_LANE[categoryDomainOf(slug) ?? ""];
    if (lane) out.add(lane);
  }
  for (const raw of slugs) {
    const lane = FEED_LANE[String(raw).trim().toLowerCase()];
    if (lane) out.add(lane);
  }
  return SPIN_LANES.filter((l) => out.has(l));
}
