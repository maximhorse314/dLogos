// constants/taxonomyDisplay.ts
// Flattens a subject's categories + tags into ONE list of chips for public rendering.
//
// Deliberately NOT in constants/taxonomy.ts: this needs getCategoryLabel from
// constants/categories.ts, and categories.ts already imports taxonomy.ts (for the
// nomination display cap), so putting it there would create a cycle. It also has no
// business in the shared contract set — the worker never renders anything.
//
// THE DISPLAY RULE: readers see one undifferentiated row of chips, categories first
// then tags. That is intentional. Categories are a closed registry stored as slugs and
// tags are free text stored as display names, but that distinction is an authoring
// concern (it governs which editor control you get); to a reader they are all just
// labels describing the subject. Categories lead because they are the broad framing.

import { getCategoryLabel } from "./categories";
import { tagDedupeKey } from "./taxonomy";

export interface TaxonomyChip {
  /**
   * Stable identifier. For a category this is its canonical slug; for a tag it is the
   * slug DERIVED from the display name (tagDedupeKey), since tags have no stored key.
   * Both are usable as a React key or a filter query value.
   */
  key: string;
  /** What the reader sees. */
  label: string;
  /**
   * Which layer the chip came from. Present for linking and analytics — a category key
   * resolves to a real taxonomy entry and a tag key does not, so only the former can
   * link to a canonical category page.
   *
   * NOT for visual differentiation: the whole point of this helper is that the two
   * render identically. Styling by `kind` reintroduces exactly the distinction the
   * flattening exists to remove.
   */
  kind: "category" | "tag";
}

/**
 * Build the chip row for a podcast, speaker, nomination or topic.
 *
 * Pass the categories you want shown — the STORED slugs for a podcast/speaker/topic, or
 * the output of resolveNominationCategories for a nomination (which has none stored).
 * Unknown category slugs still render: getCategoryLabel falls back to the raw value, so
 * a slug added to the DB ahead of the registry shows as itself rather than vanishing.
 *
 * Duplicates are removed across BOTH layers by key, so a tag that happens to match a
 * category already shown ("Crime" alongside the `crime` category) appears once. Order
 * is categories in their given order, then tags in theirs.
 */
export function resolveDisplayTaxonomy(
  categories: readonly string[] | null | undefined,
  tags: readonly string[] | null | undefined,
): TaxonomyChip[] {
  const out: TaxonomyChip[] = [];
  const seen = new Set<string>();

  for (const slug of categories ?? []) {
    const key = (slug ?? "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, label: getCategoryLabel(key), kind: "category" });
  }

  for (const tag of tags ?? []) {
    const label = (tag ?? "").trim();
    if (!label) continue;
    const key = tagDedupeKey(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, label, kind: "tag" });
  }

  return out;
}
