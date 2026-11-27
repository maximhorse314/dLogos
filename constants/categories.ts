// Relative import (not the @/ alias): both files are shared contract files reached by
// the worker through ops-runner/src/shared.ts, whose tsx runtime does not resolve
// tsconfig paths. taxonomy.ts imports nothing, so there is no cycle.
import { NOMINATION_DISPLAY_MAX_CATEGORIES, TAXONOMY_CAPS, filterToValidTags } from "./taxonomy";

export const CATEGORIES = [
  // Technology
  { slug: "ai", label: "Artificial Intelligence", domain: "Technology" },
  { slug: "ml", label: "Machine Learning", domain: "Technology" },
  { slug: "software", label: "Software Engineering", domain: "Technology" },
  { slug: "hardware", label: "Hardware & Chips", domain: "Technology" },
  { slug: "robotics", label: "Robotics", domain: "Technology" },
  { slug: "crypto", label: "Crypto & Blockchain", domain: "Technology" },
  { slug: "cybersecurity", label: "Cybersecurity", domain: "Technology" },
  { slug: "biotech", label: "Biotechnology", domain: "Technology" },
  { slug: "space", label: "Space Technology", domain: "Technology" },
  { slug: "energy-tech", label: "Energy Technology", domain: "Technology" },

  // Science
  { slug: "physics", label: "Physics", domain: "Science" },
  { slug: "math", label: "Mathematics", domain: "Science" },
  { slug: "chemistry", label: "Chemistry", domain: "Science" },
  { slug: "biology", label: "Biology", domain: "Science" },
  { slug: "neuroscience", label: "Neuroscience", domain: "Science" },
  { slug: "genetics", label: "Genetics", domain: "Science" },
  { slug: "climate-science", label: "Climate Science", domain: "Science" },
  { slug: "astronomy", label: "Astronomy", domain: "Science" },
  { slug: "medicine", label: "Medicine", domain: "Science" },
  { slug: "psychology", label: "Psychology", domain: "Science" },

  // Finance
  { slug: "economics", label: "Economics", domain: "Finance" },
  { slug: "finance", label: "Finance", domain: "Finance" },
  { slug: "venture-capital", label: "Venture Capital", domain: "Finance" },
  { slug: "startups", label: "Startups", domain: "Finance" },
  { slug: "macro", label: "Macroeconomics", domain: "Finance" },
  { slug: "trade", label: "Trade & Globalization", domain: "Finance" },
  { slug: "labor", label: "Labor & Work", domain: "Finance" },
  { slug: "housing", label: "Housing & Real Estate", domain: "Finance" },
  { slug: "crypto-finance", label: "DeFi & Crypto Finance", domain: "Finance" },

  // Politics
  { slug: "politics", label: "Politics", domain: "Politics" },
  { slug: "geopolitics", label: "Geopolitics", domain: "Politics" },
  { slug: "policy", label: "Policy", domain: "Politics" },
  { slug: "governance", label: "Governance", domain: "Politics" },
  { slug: "democracy", label: "Democracy", domain: "Politics" },
  { slug: "law", label: "Law & Justice", domain: "Politics" },
  { slug: "national-security", label: "National Security", domain: "Politics" },
  { slug: "immigration", label: "Immigration", domain: "Politics" },
  { slug: "social-movements", label: "Social Movements", domain: "Politics" },

  // History & Culture
  { slug: "history", label: "History", domain: "History & Culture" },
  { slug: "biography", label: "Biography", domain: "History & Culture" },
  { slug: "philosophy", label: "Philosophy", domain: "History & Culture" },
  { slug: "religion", label: "Religion & Spirituality", domain: "History & Culture" },
  { slug: "anthropology", label: "Anthropology", domain: "History & Culture" },
  { slug: "linguistics", label: "Linguistics", domain: "History & Culture" },
  { slug: "art", label: "Art & Design", domain: "History & Culture" },
  { slug: "literature", label: "Literature", domain: "History & Culture" },

  // Entertainment
  { slug: "music", label: "Music", domain: "Entertainment" },
  { slug: "film", label: "Film & Media", domain: "Entertainment" },

  // Health & Longevity
  { slug: "longevity", label: "Longevity", domain: "Health & Longevity" },
  { slug: "nutrition", label: "Nutrition", domain: "Health & Longevity" },
  { slug: "mental-health", label: "Mental Health", domain: "Health & Longevity" },
  { slug: "public-health", label: "Public Health", domain: "Health & Longevity" },
  { slug: "drug-policy", label: "Drug Policy & Psychedelics", domain: "Health & Longevity" },

  // Sports
  { slug: "fitness", label: "Fitness & Performance", domain: "Sports" },
  { slug: "football", label: "Football", domain: "Sports" },
  { slug: "cricket", label: "Cricket", domain: "Sports" },

  // Ideas & Epistemics
  { slug: "rationality", label: "Rationality & Epistemics", domain: "Ideas & Epistemics" },
  { slug: "forecasting", label: "Forecasting", domain: "Ideas & Epistemics" },
  { slug: "effective-altruism", label: "Effective Altruism", domain: "Ideas & Epistemics" },
  { slug: "existential-risk", label: "Existential Risk", domain: "Ideas & Epistemics" },
  { slug: "futurism", label: "Futurism", domain: "Ideas & Epistemics" },
  { slug: "game-theory", label: "Game Theory", domain: "Ideas & Epistemics" },
  { slug: "complexity", label: "Complexity & Systems", domain: "Ideas & Epistemics" },
  { slug: "decision-theory", label: "Decision Theory", domain: "Ideas & Epistemics" },

  // Business
  { slug: "entrepreneurship", label: "Entrepreneurship", domain: "Business" },
  { slug: "management", label: "Management & Leadership", domain: "Business" },
  { slug: "product", label: "Product & Design", domain: "Business" },
  { slug: "marketing", label: "Marketing", domain: "Business" },
  { slug: "operations", label: "Operations", domain: "Business" },
  { slug: "investing", label: "Investing", domain: "Business" },
  { slug: "media", label: "Media & Journalism", domain: "Business" },

  // Environment & Energy
  { slug: "climate", label: "Climate Change", domain: "Environment & Energy" },
  { slug: "energy", label: "Energy", domain: "Environment & Energy" },
  { slug: "nuclear", label: "Nuclear", domain: "Environment & Energy" },
  { slug: "sustainability", label: "Sustainability", domain: "Environment & Energy" },
  { slug: "environment", label: "Environment", domain: "Environment & Energy" },
] as const;

export const CATEGORY_SLUGS = CATEGORIES.map((c) => c.slug) as unknown as readonly [
  "ai", "ml", "software", "hardware", "robotics", "crypto", "cybersecurity", "biotech", "space", "energy-tech",
  "physics", "math", "chemistry", "biology", "neuroscience", "genetics", "climate-science", "astronomy", "medicine", "psychology",
  "economics", "finance", "venture-capital", "startups", "macro", "trade", "labor", "housing", "crypto-finance",
  "politics", "geopolitics", "policy", "governance", "democracy", "law", "national-security", "immigration", "social-movements",
  "history", "biography", "philosophy", "religion", "anthropology", "linguistics", "art", "literature",
  "music", "film",
  "longevity", "nutrition", "mental-health", "public-health", "drug-policy",
  "fitness", "football", "cricket",
  "rationality", "forecasting", "effective-altruism", "existential-risk", "futurism", "game-theory", "complexity", "decision-theory",
  "entrepreneurship", "management", "product", "marketing", "operations", "investing", "media",
  "climate", "energy", "nuclear", "sustainability", "environment"
];

export type CategorySlug = typeof CATEGORY_SLUGS[number];

/** Returns the display label for a category slug; falls back to the raw value if not found. */
export function getCategoryLabel(slug: string): string {
  const cat = CATEGORIES.find((c) => c.slug === slug);
  return cat ? cat.label : slug;
}

/** The union of every registry domain — derived once from CATEGORIES so a
 *  renamed/removed domain is a compile error everywhere it's checked against. */
export type CategoryDomain = typeof CATEGORIES[number]["domain"];

/**
 * Fixed, curated domain pills for /explore and /podcasts — deliberately NOT
 * derived from real data (contrast `deriveDomainPills`, /speakers' frequency-
 * ranked equivalent). Order is the display order. `satisfies` checks every
 * entry against the real domain union, so a renamed domain is a compile
 * error, not a silently-dead pill.
 *
 * A domain with zero real matches in the loaded set still just doesn't
 * render — no substitution, no reshuffling to backfill a slot (same rule the
 * old FEATURED_CATEGORY_SLUGS used).
 */
export const FEATURED_DOMAINS = [
  "Technology",
  "Science",
  "Business",
  "Finance",
  "Politics",
  "Entertainment",
  "Sports",
] as const satisfies readonly CategoryDomain[];

/** Reverse of getCategoryLabel: the canonical slug for a display label, or undefined. */
const LABEL_TO_SLUG: Map<string, string> = new Map(CATEGORIES.map((c) => [c.label, c.slug]));
export function categoryLabelToSlug(label: string): string | undefined {
  return LABEL_TO_SLUG.get(label);
}

/**
 * The categories shown for a nomination, derived on read — there is deliberately no
 * stored nomination-category column, so this function IS the definition.
 *
 * The rule is intersection first, union as the fallback:
 *   1. The categories the speaker and the podcast share. That common ground is the
 *      most honest description of what this pairing would actually be about.
 *   2. When they share none, the UNION of both — an off-topic guest on a show is a
 *      conversation about both worlds, so showing only one side misrepresents it.
 *   3. Capped either way at TAXONOMY_CAPS.nomination.maxCategories.
 *
 * Speaker order comes first within each branch (the guest is the subject of a
 * nomination), then any podcast-only categories. Empties and duplicates are dropped.
 * Returns [] only when both sides are empty.
 *
 * CHANGED 2026-08: the fallback used to be "all of the SPEAKER's categories", which
 * dropped the podcast's side entirely whenever there was no overlap. Live callers are
 * components/podcast/v3/v3DataMappers.ts and V3PodcastPage.tsx.
 *
 * Inputs are podcasts.categories and profiles.categories (the speaker is a profile
 * post reserved_profiles merge). NOTE: this intentionally does NOT read
 * nomination_signatures.field — that column is retained but no longer drives the
 * displayed category. See docs/tech-debt.md.
 */
export function resolveNominationCategories(
  podcastCategories: readonly string[] | null | undefined,
  speakerCategories: readonly string[] | null | undefined,
): string[] {
  const speaker = (speakerCategories ?? []).filter(Boolean);
  const podcast = (podcastCategories ?? []).filter(Boolean);
  const podcastSet = new Set(podcast);

  const overlap = speaker.filter((c) => podcastSet.has(c));
  // Speaker-first ordering, then podcast-only entries, deduped. Array.from rather than
  // a spread of the Set: this file is compiled for the Next app too, whose target
  // rejects iterating a Set without downlevelIteration.
  const resolved = overlap.length > 0 ? overlap : Array.from(new Set(speaker.concat(podcast)));

  return resolved.slice(0, NOMINATION_DISPLAY_MAX_CATEGORIES);
}

/**
 * Sanitize ONE topic's taxonomy for writing to topics.categories / topics.tags.
 *
 * Lives here rather than in either section registry because BOTH need it — the app's
 * constants/seedSectionRegistry.ts (admin review flow) and the worker's
 * campaigns/seeding/sections.ts (campaign-ops direct write) — and two copies of a
 * sanitizer are two chances to cap differently. This file is already in the shared
 * contract set, so the worker reaches it through ops-runner/src/shared.ts.
 *
 * It cannot live in constants/taxonomy.ts: that file is dependency-free and this needs
 * the registry, while categories.ts already imports taxonomy.ts (so the reverse would
 * be a cycle).
 *
 * Note the cap is applied HERE and not in TopicItemSchema: an invalid slug is dropped
 * first, so the raw count is not the real count, and inside a list of ~6 topics a schema
 * failure on one item would discard the rest.
 */
export function sanitizeTopicTaxonomy(
  raw: { categories?: unknown; tags?: unknown } | null | undefined,
): { categories: string[]; tags: string[] } {
  const src = raw ?? {};
  return {
    categories: filterToValidCategorySlugs(Array.isArray(src.categories) ? src.categories : [])
      .slice(0, TAXONOMY_CAPS.topic.maxCategories),
    tags: filterToValidTags(Array.isArray(src.tags) ? src.tags : [], TAXONOMY_CAPS.topic.maxTags),
  };
}

/** All category labels as a flat list (for LLM prompts). */
export const CATEGORY_LABELS = CATEGORIES.map((c) => c.label);

/** Categories grouped by domain (for grouped combobox UI). */
export const CATEGORIES_BY_DOMAIN = CATEGORIES.reduce<Record<string, Array<{ slug: string; label: string }>>>(
  (acc, { slug, label, domain }) => {
    if (!acc[domain]) acc[domain] = [];
    acc[domain].push({ slug, label });
    return acc;
  },
  {}
);

/** Set of canonical labels — O(1) membership for parsers/UI validation.
 *  Cast to `Set<string>` so .has() accepts arbitrary input (the underlying
 *  CATEGORY_LABELS array is typed as the union of literals because of the
 *  `as const` upstream). */
const CATEGORY_LABEL_SET: Set<string> = new Set<string>(CATEGORY_LABELS as readonly string[]);

/** True when `s` is one of the canonical category labels (case-sensitive). */
export function isValidCategoryLabel(s: string): boolean {
  return CATEGORY_LABEL_SET.has(s);
}

/**
 * Filter an arbitrary list down to canonical category labels, preserving order
 * and dedupling. Used by parsers to drop fabricated tags from LLM output and by
 * review components to sanitise pasted/edited values.
 */
export function filterToValidCategoryLabels(input: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const s = (raw ?? '').trim();
    if (!s || seen.has(s) || !CATEGORY_LABEL_SET.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

/** Set of canonical category SLUGS — O(1) membership for slug validation. */
const CATEGORY_SLUG_SET: Set<string> = new Set<string>(CATEGORY_SLUGS as readonly string[]);

/** True when `s` is one of the canonical category slugs. */
export function isValidCategorySlug(s: string): boolean {
  return CATEGORY_SLUG_SET.has(s);
}

/**
 * Filter an arbitrary list down to canonical category SLUGS, preserving order
 * and deduplicating. The slug analogue of `filterToValidCategoryLabels` — used
 * to sanitise LLM-generated / pasted category slugs before they're written to
 * podcasts.categories (which stores slugs, not labels), and by the categories
 * review picker.
 */
export function filterToValidCategorySlugs(input: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const s = (typeof raw === "string" ? raw : "").trim();
    if (!s || seen.has(s) || !CATEGORY_SLUG_SET.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

/**
 * Normalize a STORED categories list for display/editing: accepts either
 * canonical slugs (the current format) or canonical LABELS (podcasts seeded
 * via the legacy pages/api/v2/admin/seed-page/category-similar.ts endpoint
 * wrote Title Case labels like "Artificial Intelligence" straight to
 * podcasts.categories, never converted to slugs). Both resolve to the slug;
 * anything matching neither is dropped. `filterToValidCategorySlugs` alone
 * drops label-format rows entirely, which is why podcasts with legacy
 * label-format categories showed them on the live page (rendered raw) but
 * showed none in the categories Manage-modal section. Use this when loading
 * EXISTING stored values into an editor; keep using
 * `filterToValidCategorySlugs` to sanitize values about to be WRITTEN (new
 * content is always already slugs).
 */
export function normalizeToCategorySlugs(input: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const s = (typeof raw === "string" ? raw : "").trim();
    if (!s) continue;
    const slug = CATEGORY_SLUG_SET.has(s) ? s : LABEL_TO_SLUG.get(s);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
  }
  return out;
}

/**
 * Format the registry as a compact, domain-grouped block suitable for
 * injection into LLM prompts via the `{{categoryRegistry}}` placeholder.
 * Single source of truth — keeps the prompt body in sync with constants/categories.ts
 * without copy-pasting 75 labels into every prompt template.
 */
export function formatCategoryRegistryForPrompt(): string {
  return Object.entries(CATEGORIES_BY_DOMAIN)
    .map(([domain, items]) => `- ${domain}: ${items.map((i) => i.label).join(', ')}`)
    .join('\n');
}

/**
 * Domain-grouped block listing the canonical `slug (Label)` pairs — for prompts
 * that must return SLUGS (e.g. podcasts.categories stores slugs, not labels).
 * Single source of truth, injected via the `{{category_registry}}` placeholder.
 */
export function formatCategorySlugRegistryForPrompt(): string {
  return Object.entries(CATEGORIES_BY_DOMAIN)
    .map(([domain, items]) => `- ${domain}: ${items.map((i) => `${i.slug} (${i.label})`).join(', ')}`)
    .join('\n');
}

/**
 * Best-effort canonicalization of a stored category value to a registry slug.
 * `podcasts.categories` rows in the wild carry a mix of canonical slugs
 * ("politics"), display labels written where slugs belong ("Artificial
 * Intelligence"), case/spacing variants ("National Security"), and values that
 * were never in the registry ("comedy", "true crime"). This resolves the first
 * three; a value with no registry home returns null — mapping an off-registry
 * value onto a near-miss slug would misfile the show, which is worse than
 * dropping the value. (The data itself is the debt: see docs/tech-debt.md.)
 */
export function normalizeCategorySlug(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (CATEGORY_SLUG_SET.has(lower)) return lower;
  const slugish = lower.replace(/\s*&\s*|\s+/g, "-");
  if (CATEGORY_SLUG_SET.has(slugish)) return slugish;
  const byLabel = CATEGORIES.find((c) => c.label.toLowerCase() === lower);
  return byLabel ? byLabel.slug : null;
}

/** Normalize a stored category array to unique canonical slugs, order kept. */
export function normalizeCategorySlugs(input: readonly string[] | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input ?? []) {
    const slug = normalizeCategorySlug(raw);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
  }
  return out;
}

/** The registry domain a slug belongs to ("Politics", "Technology"…), or null. */
const SLUG_TO_DOMAIN: Map<string, string> = new Map(CATEGORIES.map((c) => [c.slug, c.domain]));
export function categoryDomainOf(slug: string): string | null {
  return SLUG_TO_DOMAIN.get(slug) ?? null;
}
