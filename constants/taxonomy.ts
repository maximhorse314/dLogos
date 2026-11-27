// constants/taxonomy.ts
// The categories+tags taxonomy contract, minus the zod shape itself (that lives in
// schemas/seeding/taxonomy.ts and reads its caps from here): the per-surface caps,
// tag canonicalization, and the shared prompt guidance block.
//
// SHARED CONTRACT FILE — bridged to the worker via ops-runner/src/shared.ts. Zero
// dependencies (not even zod) so it stays import-clean on both sides.
//
// The two layers, and why they differ:
//   categories — RIGID. Canonical slugs from constants/categories.ts; the model may
//     only pick from the {{category_registry}} block injected into the prompt, and
//     the slug is what lands in the DB (podcasts.categories, profiles.categories,
//     topics.categories).
//   tags       — FLEXIBLE. Free-text DISPLAY NAMES with no fixed taxonomy, stored
//     verbatim after normalizeTagDisplay. There is deliberately NO tag key column:
//     dedupe runs on a DERIVED key (tagDedupeKey), and the UI renders categories and
//     tags as one undifferentiated chip row.
//
// Because tags have no registry, the only defence against a fragmenting vocabulary
// is normalization — "AI Safety" and "AI  safety" collapse, but "AI Safety" and
// "AI Alignment" do not and cannot be reconciled later. That is a known, accepted
// tradeoff; see docs/tech-debt.md.

export type TaxonomySurface = "podcast" | "speaker" | "nomination" | "topic";

export interface TaxonomyCaps {
  /**
   * Ceiling on stored categories. `0` means the surface carries NO stored
   * categories at all — the nomination case, where categories are derived on read
   * from podcast ∩ guest (resolveNominationCategories) and are never written or
   * edited. The schema for such a surface rejects any category outright, so a
   * model cannot smuggle one in past the prompt.
   */
  maxCategories: number;
  maxTags: number;
}

/**
 * CEILINGS, NOT TARGETS. Nothing should aim for these numbers: a category earns its
 * place only when leaving it out would misrepresent the subject, and a tag only when
 * it genuinely adds. Deliberately per-surface with no global categories+tags total —
 * podcasts and speakers cover more ground than a single nomination or topic does.
 *
 * Single source of truth: the zod maxima (schemas/seeding/taxonomy.ts) AND the cap
 * wording inside the prompt (formatTaxonomyGuidanceForPrompt) both derive from this
 * table. Hand-writing a number into an ai_prompts row instead is how a prompt ends
 * up asking for more than the schema accepts, which surfaces as a validation failure
 * with no obvious cause.
 */
export const TAXONOMY_CAPS: Record<TaxonomySurface, TaxonomyCaps> = {
  podcast: { maxCategories: 5, maxTags: 3 },
  speaker: { maxCategories: 5, maxTags: 3 },
  nomination: { maxCategories: 0, maxTags: 3 },
  topic: { maxCategories: 2, maxTags: 3 },
};

/**
 * How many DERIVED categories a nomination displays.
 *
 * Deliberately NOT TAXONOMY_CAPS.nomination.maxCategories, which is 0 — that zero means
 * "a nomination never STORES categories", a seeding rule. This is a display rule for
 * the categories resolveNominationCategories computes on read from podcast ∩ guest.
 * Conflating the two would blank every nomination card, since the seeding cap is zero.
 */
export const NOMINATION_DISPLAY_MAX_CATEGORIES = 2;

/**
 * Longest accepted tag. A tag is a label, not a sentence; anything longer is a model
 * failure rather than a long tag, so filterToValidTags drops it instead of truncating
 * it into something that reads like a real label.
 */
export const MAX_TAG_LENGTH = 40;

/**
 * Canonicalize a tag for STORAGE. Trims, collapses internal whitespace, and strips a
 * leading "#" (models reach for hashtag form unprompted).
 *
 * Casing is deliberately PRESERVED, not title-cased: "AI", "mRNA" and "NATO" all
 * survive a round trip that a naive title-caser would turn into "Ai", "Mrna", "Nato".
 * Case-insensitive matching is tagDedupeKey's job instead.
 *
 * Returns "" for anything unusable, so callers can filter on falsiness.
 */
export function normalizeTagDisplay(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/^\s*#/, "").replace(/\s+/g, " ").trim();
}

/**
 * The derived comparison key for a tag — lowercased, punctuation-folded, hyphenated.
 * Used for dedupe here and, on the client, as the React key / filter value so a tag
 * chip behaves like a category slug chip without a key ever being stored.
 *
 * "AI Safety", "ai safety" and "AI-Safety" share a key; "AI Safety" and
 * "AI Alignment" do not (see the file header).
 */
export function tagDedupeKey(display: string): string {
  return display
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Sanitize an arbitrary list into storable tags: normalize, drop empties and
 * over-long entries, dedupe by derived key KEEPING THE FIRST spelling seen, and cap.
 *
 * First-wins matters: the model returns tags most-relevant-first, so the first
 * spelling is the one it considered primary.
 */
export function filterToValidTags(input: readonly unknown[], maxTags: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    if (out.length >= maxTags) break;
    const display = normalizeTagDisplay(raw);
    if (!display || display.length > MAX_TAG_LENGTH) continue;
    const key = tagDedupeKey(display);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(display);
  }
  return out;
}

/**
 * The categories-vs-tags instruction block, injected into every taxonomy-bearing
 * prompt as {{taxonomy_guidance}}. Code-owned rather than pasted into each
 * ai_prompts row, so the philosophy cannot drift across the rows that carry it and
 * admins editing a row's task text cannot silently contradict the schema.
 *
 * Cap numbers are interpolated from TAXONOMY_CAPS, never written by hand.
 *
 * THE LIMITS ARE STATED AS CONSEQUENCES, PER SURFACE, because enforcement genuinely
 * differs and a blanket claim would be a lie somewhere:
 *
 *   • Standalone sections (podcast / speaker): the CATEGORY cap is enforced by the zod
 *     schema, so exceeding it rejects the entire response. Say so.
 *   • Nomination: the schema is max(0), so returning ANY category rejects the response.
 *   • Per-item topic taxonomy: nothing is schema-capped (one over-eager item must not
 *     fail a batch of six), so extras are silently DISCARDED at the write step. Telling
 *     a topic prompt its response would be "rejected" would be false.
 *   • TAGS on every surface: never schema-capped — normalized, deduplicated and then
 *     truncated at the write step. Extras are discarded, not rejected.
 *
 * The tag limit in particular has NO structural signal left: generateStructured appends
 * the output schema, and since tags carry no maxItems the model sees no bound unless
 * this prose supplies it. Hence the explicit "beyond N are discarded, order by
 * importance", plus the dedupe warning — a model that spends its three slots on
 * "AI Safety" / "AI safety" / "AI-Safety" ends up with one tag.
 */
export function formatTaxonomyGuidanceForPrompt(surface: TaxonomySurface): string {
  const { maxCategories, maxTags } = TAXONOMY_CAPS[surface];

  // Per-ITEM taxonomy: capped by truncation, never by rejection.
  const perItem = surface === "topic";

  const tagRules = [
    `HARD LIMIT: at most ${maxTags} tags. Tags beyond the first ${maxTags} are DISCARDED, so put the most important first.`,
    `Near-duplicate tags collapse into one — "AI Safety", "AI safety" and "AI-Safety" all count as the SAME tag, so do not spend separate slots on variants of one idea. Casing is preserved exactly as you write it, so acronyms like "AI", "mRNA" and "NATO" stay correct.`,
  ];

  // A tags-only surface (nomination) has its categories derived elsewhere, so the
  // model is told they already exist and must not be re-picked — otherwise it
  // reasonably assumes the omission is an oversight and returns some anyway.
  if (maxCategories === 0) {
    return [
      "TAGS",
      `Tags are short free-text display names you write yourself, in natural title case (for example "Prison Reform"), never registry slugs.`,
      "",
      ...tagRules,
      "",
      `This limit is a CEILING, not a target. Returning one strong tag, or none at all, is better than padding to ${maxTags}. Add a tag only when it genuinely enriches the picture.`,
      "",
      "Categories for this subject are already determined elsewhere and are NOT yours to choose. Do NOT return a categories list — returning one makes the whole response INVALID. Your tags should add what those broad categories cannot express on their own: the specific, niche, concrete things this is actually about.",
    ].join("\n");
  }

  const categoryLimit = perItem
    ? `HARD LIMIT: at most ${maxCategories} categories per item. Categories beyond the first ${maxCategories} are DISCARDED, so put the most important first.`
    : `HARD LIMIT: at most ${maxCategories} categories. Returning more than ${maxCategories} makes the whole response INVALID and it will be rejected — this is a strict schema constraint, not a preference.`;

  return [
    "CATEGORIES AND TAGS",
    "Categories are the rigid layer: pick them ONLY from the registry above and copy each slug exactly as written. A slug that is not in the registry is dropped, so an invented one is a wasted slot. Tags are the flexible layer: short free-text display names you write yourself, in natural title case (for example \"Prison Reform\"), never registry slugs.",
    "",
    categoryLimit,
    ...tagRules,
    "",
    `Both limits are CEILINGS, not targets. Fewer is better than padded. Add a category only when leaving it out would misrepresent the subject, and a tag only when it genuinely enriches the picture. Do not reach for ${maxCategories} categories or ${maxTags} tags just because they are allowed — one precise category and one precise tag beats a full list of loose ones.`,
    "",
    "Together the two layers express the nuance and spectrum of what is actually covered. How they relate is yours to decide from the subject itself:",
    // The example slug MUST be a real registry entry. An invented one here (an earlier
    // draft used `crime`, which does not exist — the registry has `law`) teaches the
    // model that plausible-looking slugs are acceptable, which is the exact failure the
    // registry constraint exists to prevent.
    "- When the categories already describe the whole subject, use tags to go NARROW: the specific, niche things inside it. A true-crime show might take the single category `law`, with tags \"Murder Investigations\" and \"Wrongful Convictions\".",
    "- When the subject ranges wider than any set of categories can hold, use tags to WIDEN: extend coverage into what the categories leave out.",
    "",
    "A tag does NOT have to sit underneath one of the categories you chose. It may be orthogonal to all of them.",
  ].join("\n");
}

/**
 * Whether a subject's taxonomy is complete: at least one category AND at least one
 * tag. A nomination (whose categories are always []; see TaxonomyCaps.maxCategories)
 * is never "satisfied" by this check on its own — callers on that surface check
 * `tags.length > 0` directly instead, since there is no categories column to wait on.
 */
export function isTaxonomySatisfied(
  categories?: readonly unknown[] | null,
  tags?: readonly unknown[] | null,
): boolean {
  return (categories?.length ?? 0) > 0 && (tags?.length ?? 0) > 0;
}
