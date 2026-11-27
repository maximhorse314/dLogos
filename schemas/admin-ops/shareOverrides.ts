import { z } from "zod";

// Persisted per-page share-image overrides (spec §5, D8). Lives inside
// `page_config.share_overrides` on `podcasts`, `profiles` and
// `podcast_nomination_metadata` — the three page kinds the admin hub edits.
//
// WHY IT LIVES IN page_config RATHER THAN ITS OWN COLUMN: the override IS page
// configuration, it is written by the same admin surface, and it inherits the
// column's existing shallow-merge write path for free. The cost is that all
// three page-config schemas must DECLARE it — the podcast/profile ones are
// `.strict()` and would reject the whole layout save on a page that carries an
// override, and the nomination one silently STRIPS undeclared keys, which is the
// quieter half of the same bug.
//
// A blank string means "clear this key" at the API boundary, for EVERY key here
// (the four image URLs and the two CTA fields alike). The admin route strips
// blanks before writing, so the STORED object only ever carries real values — and
// when nothing survives the strip the key is removed entirely rather than
// persisted as `{}` (an empty object reads as "an override was set" to anyone
// eyeballing the row).
//
// Shared contract file: imports ONLY zod.
// Blank is checked AFTER trimming, deliberately: the hub's inputs express "clear
// this" as an emptied text field, and a field the admin blanked out by selecting
// its contents and hitting space is the same intent as one they emptied. A URL is
// likewise trimmed before the scheme check so a pasted value with a stray trailing
// space is accepted rather than rejected as "not an http URL".
// (Reviewed and signed off: accepting a whitespace-only value here is safe
// because the admin route strips it before the write, so nothing blank is ever
// stored, and the scheme check still rejects everything hostile.)
const httpUrl = z
  .string()
  .max(2000)
  .refine((v) => v.trim() === "" || /^https?:\/\//i.test(v.trim()), { message: "must be an http(s) URL" });

/**
 * THE CARD'S CALL TO ACTION. Two keys, and neither is a URL — the http refine
 * above must never reach them, or "Vote now" would be rejected as "not an http
 * URL". The RENDERER lives on the share-card branch (five styles, label capped at
 * 40); this schema is the half that stores and edits them, so what it owes the
 * renderer is that a stored style is always one it can draw.
 *
 * `ctaStyle` is therefore an ENUM, not free text: a typo here would reach the
 * canvas as an unknown style and be drawn as nothing, which looks like the CTA
 * feature failing rather than like a bad value.
 *
 * BLANK MEANS CLEAR, uniformly with every other key in this object (see the
 * header). The route parses BEFORE it strips, so a strict enum alone would answer
 * 400 to an admin who cleared the select — the one action that must always work.
 * `""` is accepted and then dropped by `stripBlankOverrides`, so nothing blank is
 * ever stored and a STORED label is always 1..40 trimmed characters.
 */
export const CTA_STYLES = ["primary", "gold", "goldOutline", "secondary", "none"] as const;
export type ShareCtaStyle = (typeof CTA_STYLES)[number];

const CTA_LABEL_MAX = 40;
const ctaLabel = z
  .string()
  // Bounded on the RAW string as well, so a megabyte of whitespace cannot be sent
  // to be trimmed down to something acceptable.
  .max(200)
  .refine((v) => v.trim().length <= CTA_LABEL_MAX, {
    message: `must be ${CTA_LABEL_MAX} characters or fewer`,
  });

const ctaStyle = z.union([z.enum(CTA_STYLES), z.literal("")]);

/**
 * WHICH END OF THE FOOTER THE BUTTON SITS AT. Same shape as `ctaStyle` for the
 * same reasons: an enum so a typo cannot reach the canvas as an alignment it
 * cannot draw, and `""` accepted so clearing the select is never a 400 (the
 * route strips blanks before the write, so a STORED value is always real).
 *
 * DEFAULT LEFT, and the default is the RENDERER's rather than a value written
 * here: absent means "the family decides", and the handful of compositions
 * designed on a centre spine already centre themselves. Writing `left` into
 * every row to express the default would silently un-centre those.
 */
export const CTA_ALIGNS = ["left", "center"] as const;
export type ShareCtaAlign = (typeof CTA_ALIGNS)[number];

const ctaAlign = z.union([z.enum(CTA_ALIGNS), z.literal("")]);

/** Narrows a `<select>` value or a stored blob's field, beside its one list. */
export function isCtaAlign(v: string): v is ShareCtaAlign {
  return (CTA_ALIGNS as readonly string[]).includes(v);
}

/**
 * Narrows an arbitrary string (a `<select>`'s value, a stored blob's field) to a
 * style the renderer can draw, or `""` for "no override". Lives beside CTA_STYLES
 * so there is exactly one list: a second copy of the five is how a style gets
 * added to the schema and silently stays unselectable in the UI.
 */
export function isCtaStyle(v: string): v is ShareCtaStyle {
  return (CTA_STYLES as readonly string[]).includes(v);
}

/**
 * Which stored image is this page's actual og:image, expressed in the SAME
 * code space the storage layer and `?t=` already use: a tone code (`gd`,
 * `gc`, `gt`, `gr`, `gh`, `pd`, `sd`) or a custom-upload slot (`c1`..`c9`).
 * Not an enum here on purpose — the valid set differs per entity kind (a
 * nomination has five tones, a podcast/speaker has one), and this schema is
 * shared by all three page kinds' page_config. Semantic validation (is this
 * code legal for THIS kind) happens where the kind is known: the SSR resolver
 * and the hub's own UI, both of which import the real code list from
 * `lib/share-templates/config.ts` (not importable here — shared contract file,
 * zod only). A blank string means "clear this key", same as every other key.
 */
const seoDefaultVariant = z
  .string()
  .max(12)
  .refine((v) => v.trim() === "" || /^[a-z][a-z0-9]{0,11}$/i.test(v.trim()), {
    message: "not a valid variant code",
  });

export const ShareOverridesSchema = z
  .object({
    // Maps onto the guest card's speaker image — the canvas data calls that field
    // `guestImageUrl`; the hub calls the control "speaker image". The rename
    // happens once, in lib/share-templates/effectiveImages.ts.
    speakerImageUrl: httpUrl.optional(),
    podcastImageUrl: httpUrl.optional(),
    backgroundUrl: httpUrl.optional(),
    sponsorLogoUrl: httpUrl.optional(),
    ctaLabel: ctaLabel.optional(),
    ctaStyle: ctaStyle.optional(),
    ctaAlign: ctaAlign.optional(),
    seoDefaultVariant: seoDefaultVariant.optional(),
  })
  .strict();

export type ShareOverridesInput = z.infer<typeof ShareOverridesSchema>;
