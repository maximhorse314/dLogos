import React from "react";
import { resolveDisplayTaxonomy, type TaxonomyChip } from "@/constants/taxonomyDisplay";

export interface TaxonomyChipsProps {
  /** Canonical category slugs. For a nomination pass the DERIVED set (podcast ∩ guest). */
  categories?: string[] | null;
  /** Freeform display-name tags. */
  tags?: string[] | null;
  /** Pre-flattened chips, when the caller already computed them (e.g. V3Nominee.taxonomy). */
  chips?: TaxonomyChip[];
  /**
   * How many to render before collapsing the rest into a "+N" affordance. The overflow
   * carries the remaining labels in its `title`, so nothing is unreachable.
   */
  max?: number;
  /** 'chips' (default) full pills; 'text' a compact single line for dense card rows. */
  variant?: "chips" | "text";
  className?: string;
}

/**
 * The ONE reader-facing taxonomy row. Categories first, then tags, styled IDENTICALLY —
 * a reader has no reason to care which layer a label came from, which is the whole point
 * of resolveDisplayTaxonomy. Anything that shows a subject's taxonomy should render this
 * rather than mapping labels itself, so the five surfaces cannot drift apart.
 *
 * Deliberately NOT styled per `kind`. That field exists for linking and analytics only;
 * colouring by it would reintroduce exactly the distinction the flattening removes.
 */
export function TaxonomyChips({
  categories,
  tags,
  chips,
  max = 3,
  variant = "chips",
  className,
}: TaxonomyChipsProps) {
  const resolved = chips ?? resolveDisplayTaxonomy(categories ?? [], tags ?? []);
  if (resolved.length === 0) return null;

  const shown = resolved.slice(0, max);
  const overflow = resolved.slice(max);
  const overflowTitle = overflow.map((c) => c.label).join(", ");

  if (variant === "text") {
    // Dense rows (mobile cards, episode meta lines) where a pill would crowd the layout:
    // same content and same order, just no chrome.
    return (
      <span className={`text-xs text-gray-500 dark:text-gray-400 truncate ${className ?? ""}`}>
        {shown.map((c) => c.label).join(" · ")}
        {overflow.length > 0 && <span title={overflowTitle}>{` +${overflow.length}`}</span>}
      </span>
    );
  }

  return (
    <div className={`flex flex-wrap items-center gap-1 ${className ?? ""}`}>
      {shown.map((chip) => (
        <span
          key={chip.key}
          className="inline-block max-w-[10rem] truncate rounded-full border border-gray-200 bg-gray-100 px-2 py-0.5 text-xs text-gray-500 dark:border-dld-white/10 dark:bg-dld-white/5 dark:text-gray-400"
        >
          {chip.label}
        </span>
      ))}
      {overflow.length > 0 && (
        <span
          className="flex-shrink-0 text-xs text-gray-400 dark:text-gray-500"
          title={overflowTitle}
        >
          +{overflow.length}
        </span>
      )}
    </div>
  );
}
