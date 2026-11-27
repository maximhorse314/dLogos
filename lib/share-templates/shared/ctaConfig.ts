/**
 * The site-wide CTA config (`schemas/shareCardCta.ts`) applied to a card.
 *
 * ONE LAYERING RULE, most specific first, per field:
 *   the page's own override (`page_config.share_overrides`, already on `data.cta`)
 *   -> this template's settings -> the global defaults -> the family's design.
 *
 * Applied inside `renderCandidate`, the one function every card is drawn
 * through (stored og:images, the hub, the public carousels, the rally deck,
 * the admin catalog), so no surface can draw a card without it.
 */

import type { ShareCardCtaConfig, ShareCtaSettings } from "@/schemas/shareCardCta";
import type { CandidateData, CandidateKind, CardCta } from "./types";

/** Defaults with the template's fields on top. An absent (or undefined) field inherits. */
export function effectiveTemplateSettings(kind: CandidateKind, config: ShareCardCtaConfig): ShareCtaSettings {
  const out: ShareCtaSettings = {};
  for (const layer of [config.defaults, config.templates[kind]]) {
    if (!layer) continue;
    for (const [key, value] of Object.entries(layer)) {
      if (value !== undefined) (out as Record<string, unknown>)[key] = value;
    }
  }
  return out;
}

/**
 * The card's CTA after layering, or null when nothing at any level is set (the
 * family draws its own design). A page's explicit style, `none` included, beats
 * the template's on/off toggle: it is the more specific instruction.
 */
export function layerCta(kind: CandidateKind, page: CardCta | null | undefined, config: ShareCardCtaConfig | null | undefined): CardCta | null {
  if (!config) return page ?? null;
  const t = effectiveTemplateSettings(kind, config);
  const style = page?.style ?? (t.enabled === false ? "none" : t.style);
  const label = page?.label?.trim() ? page.label : (t.label ?? "");
  const align = page?.align ?? t.align;
  const url = page?.url ?? t.url;
  // The entity's share link is per card, never configured, so it rides through.
  const siteLabel = page?.siteLabel || undefined;
  if (!style && !label && !align && !url && !siteLabel) return null;
  return {
    label,
    ...(style ? { style } : null),
    ...(align ? { align } : null),
    ...(url ? { url } : null),
    ...(siteLabel ? { siteLabel } : null),
  };
}

/** The item with its CTA layered. Returns the SAME item when the config changes nothing. */
export function withTemplateCta(item: CandidateData, config: ShareCardCtaConfig | null | undefined): CandidateData {
  if (!config) return item;
  const page = (item.data as { cta?: CardCta | null }).cta ?? null;
  const cta = layerCta(item.kind, page, config);
  if (cta === page) return item;
  return { ...item, data: { ...item.data, cta } } as CandidateData;
}
