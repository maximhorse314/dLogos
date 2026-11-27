import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { EMPTY_SHARE_CARD_CTA, ShareCardCtaConfigSchema, type ShareCardCtaConfig } from "@/schemas/shareCardCta";
import { CANDIDATE_LABEL } from "@/lib/share-templates/shared/types";
import { configJson, readConfig, writeConfig } from "./config";

/**
 * The share cards' site-wide CTA config: ONE `app_configs` row of validated JSON
 * (schema in `schemas/shareCardCta.ts`). Read by the admin editor and by every card render.
 *
 * A missing row is the ordinary "nothing configured" answer. A DRIVER ERROR THROWS: answering empty
 * would show the admin an empty form over a real stored config, and the next save would write that
 * emptiness back. A malformed stored value resolves to empty: the cards then draw their own designs,
 * which is always a valid card.
 */
export const SHARE_CARD_CTA_KEY = "share_card_cta";

/** The pure parse of a stored value (text or JSON); malformed is empty. */
export function parseShareCardCta(raw: unknown): ShareCardCtaConfig {
  const source = configJson(raw);
  if (source == null) return EMPTY_SHARE_CARD_CTA;
  const parsed = ShareCardCtaConfigSchema.safeParse(source);
  return parsed.success ? parsed.data : EMPTY_SHARE_CARD_CTA;
}

/** A variant of the config reader: the saved config, empty when nothing is configured. */
export function getShareCardCta(db: Db): Promise<ShareCardCtaConfig> {
  return readConfig(db, SHARE_CARD_CTA_KEY, ShareCardCtaConfigSchema, EMPTY_SHARE_CARD_CTA);
}

/**
 * Saves the site-wide CTA config: validated with the reader's schema, a template key that is not a
 * real card family refused (a typo cannot be stored as a template nobody can see or clear), and
 * templates with nothing set dropped so the row carries only real overrides. Refusals are
 * `invalid_input` with `details.reason` ("invalid_config" | "unknown_template").
 */
export async function saveShareCardCta(db: Db, input: unknown): Promise<{ config: ShareCardCtaConfig }> {
  const parsed = ShareCardCtaConfigSchema.safeParse(input ?? {});
  if (!parsed.success) {
    throw new AppError("invalid_input", { details: { reason: "invalid_config", fields: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) } });
  }
  const unknown = Object.keys(parsed.data.templates).filter((k) => !(k in CANDIDATE_LABEL));
  if (unknown.length) throw new AppError("invalid_input", { details: { reason: "unknown_template", templates: unknown } });
  const templates = Object.fromEntries(Object.entries(parsed.data.templates).filter(([, v]) => Object.keys(v).length > 0));
  const config: ShareCardCtaConfig = { defaults: parsed.data.defaults, templates };
  await writeConfig(db, SHARE_CARD_CTA_KEY, config);
  return { config };
}
