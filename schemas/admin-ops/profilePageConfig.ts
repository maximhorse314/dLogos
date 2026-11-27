import { z } from "zod";
import { ShareOverridesSchema } from "./shareOverrides";

// Canonical zod shape for `profiles.page_config` (JSONB) as written through the
// admin write path. Shared contract file (worker reaches it via shared.ts) so it
// imports ONLY zod. Mirrors schemas/admin-ops/podcastPageConfig.ts, scoped down to
// what the speaker page actually needs: per-section visibility/order/title
// overrides for the page's real rendered regions (topics/nominations/media/
// dive-deeper/activity/fans — NOT bio/socials, which are profiles columns, not
// page_config; see docs/tech-debt.md "Speaker page has no whole-page hide toggle"
// for why there is no top-level `hidden` key here unlike the podcast/nomination
// shape — the speaker page is ISR and can't SSR-bypass a hide check for admins).
//
// Single-column, one writer today (the page_layout section owns the whole
// column), but modeled as a `merge` patch — same mechanism as podcasts.page_config
// — so a future section can add its own top-level key without a clobber risk.

const pageSectionSchema = z
  .object({
    id: z.string().min(1),
    visible: z.boolean(),
    order: z.number().int(),
    // Per-section heading overrides (admin-editable in the Layout card). Absent =
    // the page falls back to the section's default title/subtitle.
    title: z.string().optional(),
    subtitle: z.string().optional(),
  })
  .strict();

// Full page_config shape (all keys optional — page_config rows are sparse).
export const ProfilePageConfigSchema = z
  .object({
    sections: z.array(pageSectionSchema).max(20).optional(),
    // Admin-hub share-image overrides. Declared here because this schema is
    // `.strict()`: without it the first layout save on a page that carries an
    // override rejects the WHOLE config, not just the key it does not know.
    share_overrides: ShareOverridesSchema.optional(),
    // Which view renders at this profile's URL ("speaker" = KOL view, "fan" =
    // fan view). `null` is a real, stored value here — it is how a save
    // expresses "go back to the node_type/follower-count default" (the field
    // is always present on the review card, so a save always writes one of the
    // three states rather than leaving a prior value stranded).
    view_override: z.enum(["speaker", "fan"]).nullable().optional(),
  })
  .strict();

// A patch = any subset of the known top-level keys (used by the `merge` write
// action). `.strict()` already rejects unknown keys; the schema is all-optional.
export const ProfilePageConfigPatchSchema = ProfilePageConfigSchema;

export type ProfilePageConfigInput = z.infer<typeof ProfilePageConfigSchema>;
