import { z } from "zod";
import { nomineeIdentityFields, requireNomineeIdentity } from "./nomineeIdentity";
import { ShareOverridesSchema } from "./shareOverrides";

// Canonical nomination page-section id enum. This is the single zod-only source
// for the persisted page_config section ids; lib/nomination/sections.ts (the
// manifest) derives its NominationSectionId type from this and enumerates one
// entry per id. Kept zod-only so the worker can import it via shared.ts.
export const NominationSectionIdSchema = z.enum([
  "context",
  "voices",
  "catalysts",
  "updates",
  "shape",
  "pledges",
  "supporters",
  "featured_videos",
  "deep_dive",
  "related",
  "saying",
  "share",
  "topics_carousel",
  "stats",
  "activity_chiron",
  "hero_speaker_overlay",
  "sponsor",
]);
export type NominationSectionId = z.infer<typeof NominationSectionIdSchema>;

export const NominationPageSectionSchema = z.object({
  id: NominationSectionIdSchema,
  visible: z.boolean(),
  order: z.number().int().min(0).max(100),
  title: z.string().trim().max(80).optional(),
  subtitle: z.string().trim().max(200).optional(),
});
export type NominationPageSection = z.infer<typeof NominationPageSectionSchema>;

// Canonical page_config shape — shared by the metadata PUT route AND the
// ops-runner write path. `hidden` (default off) makes the page 404 for
// non-admins (Task 9).
export const PageConfigSchema = z
  .object({
    sections: z.array(NominationPageSectionSchema).max(20).optional(),
    activity_feed_speed: z.number().int().min(5).max(200).optional(),
    hidden: z.boolean().optional(),
    // Admin-hub share-image overrides. This schema is NOT `.strict()`, so an
    // undeclared key does not fail loudly — it is silently DROPPED on the next
    // metadata write, which is why declaring it matters just as much here.
    share_overrides: ShareOverridesSchema.optional(),
  })
  .nullable();
export type NominationPageConfig = z.infer<typeof PageConfigSchema>;

// One source entry attached to the why_this_matters section. Stored in the
// `sources` jsonb column. Unknown keys are stripped (zod default) so callers can
// pass richer objects without tripping the strict row schema.
export const NominationSourceSchema = z.object({
  title: z.string().trim().min(1),
  url: z.string().trim().min(1),
  source: z.string().optional(),
});
export type NominationSource = z.infer<typeof NominationSourceSchema>;

/**
 * Canonical normalizer for why_this_matters `sources` — the single source of
 * truth used by every writer (seed formatRows, manage buildWriteOps, and the
 * legacy registry buildPayload). Drops incomplete entries, trims, caps at 10.
 * Zod-only so it lives in the shared contract file.
 */
export function cleanSources(raw: unknown): { title: string; url: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { title: string; url: string }[] = [];
  for (const item of raw) {
    // Skip soft-deleted sources (removed in the review but restorable) — they
    // must not be written.
    if (item && typeof item === "object" && (item as { _deleted?: boolean })._deleted) continue;
    const parsed = NominationSourceSchema.safeParse(item);
    if (parsed.success) out.push({ title: parsed.data.title, url: parsed.data.url });
    if (out.length >= 10) break;
  }
  return out;
}

// Insert/upsert schema for podcast_nomination_metadata via the admin write path.
// Strict — every writable column must be declared. why_this_matters (the content
// section), its `sources`, custom_title (the page heading override), and
// page_config (the manage modal layout) are the columns the modal writes.
//
// Nominee identity is `nominee_profile_id`; `x_handle` is derived by trigger and
// NULL for an X-less nominee — see ./nomineeIdentity.
const whyThisMattersRowSchema = z
  .object({
    podcast_id: z.string().uuid(),
    ...nomineeIdentityFields,
    why_this_matters: z.string().nullish(),
    sources: z.array(NominationSourceSchema).max(10).nullish(),
    // Freeform display-name tags for the nomination (constants/taxonomy.ts). Note
    // there is deliberately NO `categories` column here: a nomination's categories are
    // DERIVED on read from podcast ∩ guest (resolveNominationCategories) and are never
    // stored, so this surface is tags-only.
    tags: z.array(z.string()).nullish(),
    // Main page-heading override (sibling column to page_config), editable from
    // the Manage modal via the batched save path.
    custom_title: z.string().trim().max(200).nullish(),
    page_config: PageConfigSchema.optional(),
  })
  .strict();

export const whyThisMattersInsertSchema = whyThisMattersRowSchema.superRefine(requireNomineeIdentity);

// Derived from the un-refined base: an UPDATE matches an existing row by id, so
// it must not be forced to restate the nominee identity.
export const whyThisMattersUpdateSchema = whyThisMattersRowSchema.partial();

export type WhyThisMattersInsert = z.infer<typeof whyThisMattersInsertSchema>;
export type WhyThisMattersUpdate = z.infer<typeof whyThisMattersUpdateSchema>;
