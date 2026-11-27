import { z } from "zod";
import { CTA_ALIGNS, CTA_STYLES } from "@/schemas/admin-ops/shareOverrides";

/**
 * The share cards' call to action, configured ONCE for the whole site: global
 * defaults plus a per-template override, keyed by the template's candidate kind
 * (`nomination-milestone`, `podcast-board`, ...). Stored as one `app_configs`
 * row (`services/appConfig/shareCardCta.ts`), edited on /admin/share-cards.
 *
 * Every field is optional: absent means "inherit" (template -> defaults -> the
 * family's own design). A page's own `share_overrides` CTA still wins over all
 * of it; the layering lives in `lib/canvas-share/candidates/ctaConfig.ts`.
 *
 * `enabled` is the on/off toggle, separate from `style` so turning a template
 * back on never has to pick a style for it (the family's own stays reachable).
 * `url` is PRINTED on the card in place of the `dlogos.xyz` footer signature;
 * a PNG cannot carry a link.
 */

export const SHARE_CTA_LABEL_MAX = 40;
export const SHARE_CTA_URL_MAX = 200;

/** Every style but `none`: hiding the button is `enabled: false`. */
const visibleStyles = CTA_STYLES.filter((s) => s !== "none") as [Exclude<(typeof CTA_STYLES)[number], "none">, ...Array<Exclude<(typeof CTA_STYLES)[number], "none">>];

export const ShareCtaSettingsSchema = z
  .object({
    enabled: z.boolean().optional(),
    label: z.string().trim().min(1).max(SHARE_CTA_LABEL_MAX).optional(),
    style: z.enum(visibleStyles).optional(),
    align: z.enum(CTA_ALIGNS).optional(),
    url: z
      .string()
      .trim()
      .max(SHARE_CTA_URL_MAX)
      .refine((v) => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(v), { message: "must be an http(s) URL" })
      .optional(),
  })
  .strict();

export const ShareCardCtaConfigSchema = z
  .object({
    defaults: ShareCtaSettingsSchema.default({}),
    templates: z.record(z.string().max(64), ShareCtaSettingsSchema).default({}),
  })
  .strict();

export type ShareCtaSettings = z.infer<typeof ShareCtaSettingsSchema>;
export type ShareCardCtaConfig = z.infer<typeof ShareCardCtaConfigSchema>;

export const EMPTY_SHARE_CARD_CTA: ShareCardCtaConfig = { defaults: {}, templates: {} };
