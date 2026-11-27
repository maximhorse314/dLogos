/**
 * Effective share images — THE one place `override ?? raw` is decided (spec §5).
 *
 * WHY IT HAS TO BE ONE PLACE. The server mint (services/shareCards) draws every
 * stored card from the RAW image URLs off the podcast/profile row, whenever the
 * stored object is missing, and the browser previews draw from the same raw
 * facts. So an admin's persisted override is only durable if the substitution
 * happens INSIDE both, through this one resolver — anywhere else and the next
 * redraw quietly reverts it.
 */

import type { ShareCtaAlign as ShareCtaAlignValue, ShareCtaStyle as ShareCtaStyleValue } from "@/schemas/admin-ops/shareOverrides";

/**
 * Every key `page_config.share_overrides` may carry.
 *
 * THE LAST THREE ARE NOT IMAGES. `ctaLabel`/`ctaStyle`/`ctaAlign` are the card's call to
 * action: stored and edited by the hub, DRAWN by the share-card renderer on the
 * cards branch. They belong in this list because they are persisted overrides and
 * `stripBlankOverrides` has to treat them like every other key.
 * `resolveEffectiveShareImages` forwards them as their OWN fields on the resolved
 * opts (`ResolvedShareCta`) — never substituted into an image slot, which is
 * exactly the kind of quiet nonsense a shared key list invites.
 *
 * `seoDefaultVariant` IS NOT AN IMAGE FIELD EITHER — it is a code (a tone like
 * `gd` or a custom slot like `c3`) naming which stored variant this page's
 * og:image resolves to, read by the three SSR pages, never by the canvas
 * renderer. It rides in this same list purely so `stripBlankOverrides` strips
 * it like every other key; `resolveEffectiveShareImages` below deliberately
 * does NOT forward it, so it can never leak into a render.
 */
export const SHARE_OVERRIDE_KEYS = [
  "speakerImageUrl",
  "podcastImageUrl",
  "backgroundUrl",
  "sponsorLogoUrl",
  "ctaLabel",
  "ctaStyle",
  "ctaAlign",
  "seoDefaultVariant",
] as const;
export type ShareOverrideKey = (typeof SHARE_OVERRIDE_KEYS)[number];

/**
 * Re-exported from the zod schema rather than restated here. The schema stays
 * authoritative — one list of the five styles, so a style cannot be added there
 * and stay unselectable, or typed here and be rejected at the boundary.
 */
export type ShareCtaStyle = ShareCtaStyleValue;
export type ShareCtaAlign = ShareCtaAlignValue;

/**
 * `ctaStyle` is narrowed at COMPILE time, not only by zod: every other key is a
 * free-text URL, but this one has five legal values and a sixth would reach the
 * canvas as an unknown style and be drawn as nothing. `""` is carried explicitly
 * because it is the boundary's "clear this key" (stripBlankOverrides removes it),
 * and it is NOT the same as `none`, which is a real instruction to draw no button.
 */
export type ShareOverrides = Partial<Record<ShareOverrideKey, string>> & {
  ctaStyle?: ShareCtaStyleValue | "";
  /** Same narrowing, same "" -> clear, for the same reason. */
  ctaAlign?: ShareCtaAlignValue | "";
};

/**
 * The raw image fields a share card renders. `guestImageUrl` is the canvas's own
 * name for what the hub calls the "speaker image" — the rename happens here and
 * nowhere else.
 */
export interface RawShareImages {
  guestImageUrl?: string;
  podcastImageUrl?: string;
  backgroundUrl?: string;
  sponsorLogoUrl?: string;
}

/** A blank (or whitespace-only) override means "no override", never "blank image". */
const clean = (v?: string): string | undefined => {
  const t = v?.trim();
  return t ? t : undefined;
};

/**
 * The two persisted NON-image overrides, carried on the resolved opts as their
 * own fields (never substituted into an image slot). The chokepoints hand the
 * resolved opts to the candidates mappers (`fromGenerateOpts.ts`), which turn
 * these into the card's `cta` for `resolveCta`. `""` never survives resolution:
 * it is the boundary's "clear this key", not the "none" style.
 */
export interface ResolvedShareCta {
  ctaLabel?: string;
  ctaStyle?: ShareCtaStyleValue;
  ctaAlign?: ShareCtaAlignValue;
}

/**
 * Apply persisted overrides to a raw image set. Returns the SAME object when
 * there is nothing to apply, so a caller can use identity to skip work.
 *
 * `ctaLabel`/`ctaStyle` ride along as their own fields (see `ResolvedShareCta`)
 * rather than being substituted into an image slot — the renderer's mappers
 * read them from the resolved opts, so an admin's CTA survives every
 * regeneration path exactly the way an image override does.
 */
export function resolveEffectiveShareImages<T extends RawShareImages>(
  raw: T,
  overrides: ShareOverrides | null | undefined
): T & ResolvedShareCta {
  if (!overrides) return raw;
  const speaker = clean(overrides.speakerImageUrl);
  const podcast = clean(overrides.podcastImageUrl);
  const background = clean(overrides.backgroundUrl);
  const sponsorLogo = clean(overrides.sponsorLogoUrl);
  const ctaLabel = clean(overrides.ctaLabel);
  const ctaStyle = overrides.ctaStyle || undefined;
  const ctaAlign = overrides.ctaAlign || undefined;
  if (!speaker && !podcast && !background && !sponsorLogo && !ctaLabel && !ctaStyle && !ctaAlign) return raw;
  return {
    ...raw,
    guestImageUrl: speaker ?? raw.guestImageUrl,
    podcastImageUrl: podcast ?? raw.podcastImageUrl,
    backgroundUrl: background ?? raw.backgroundUrl,
    sponsorLogoUrl: sponsorLogo ?? raw.sponsorLogoUrl,
    ...(ctaLabel ? { ctaLabel } : null),
    ...(ctaStyle ? { ctaStyle } : null),
    ...(ctaAlign ? { ctaAlign } : null),
  };
}

/**
 * THE blank-stripper. Blank/whitespace-only means "clear this key", so it is
 * dropped rather than stored — and when nothing survives, the caller removes the
 * key entirely rather than persisting `{}` (an empty object reads as "an override
 * was set", both to a human and to any `!!config.share_overrides` check).
 *
 * One implementation on purpose: the admin route and the hub's Apply button both
 * decide what "blank" means, and two copies of that rule drift into a preview
 * that shows something the save did not store.
 */
export function stripBlankOverrides<T extends ShareOverrides>(overrides: T): T {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(overrides)) {
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (trimmed) out[key] = trimmed;
  }
  return out as T;
}

/**
 * A page as the share-link and override reads name it (ids or slugs).
 */
export interface ShareEntityRef {
  kind: "podcast" | "speaker" | "nomination";
  podcast?: string | null;
  profile?: string | null;
}
