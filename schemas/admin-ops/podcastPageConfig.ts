import { z } from "zod";
import { ShareOverridesSchema } from "./shareOverrides";

// Canonical zod shape for `podcasts.page_config` (JSONB) as written through the
// admin write path. Shared contract file (worker reaches it via shared.ts) so it
// imports ONLY zod. Mirrors interfaces/podcast.ts `PodcastPageConfig`, plus a new
// top-level `hidden` flag (parity with nomination's hide-page).
//
// IMPORTANT — single-column, many writers. `page_config` is one JSONB column but
// several sections + the layout card each own DISTINCT top-level keys
// (similar_pods / spotlight_data+featured_episode_* / hero+
// sections+pledge+boost+hidden+page_variant). The write path therefore uses a
// `merge` action that SHALLOW-merges a patch into the column at the DB
// (`page_config || patch`, atomic) so independent section saves never clobber
// each other. This schema validates a PATCH: a subset of known top-level keys
// (`.strict().partial()` rejects unknown keys, allows any subset).

const heroSectionSchema = z
  .object({
    id: z.enum(["stats", "activity_feed"]),
    visible: z.boolean(),
    order: z.number().int(),
  })
  .strict();

// PASSTHROUGH (not strict): the Layout card loads the FULL stored `hero` blob and
// re-writes it wholesale on save. A prod podcast may carry hero keys not modeled
// here; `.strict()` would reject the whole layout save. Passthrough preserves
// unknown keys instead of dropping/rejecting them.
const heroSchema = z
  .object({
    show_stats: z.boolean().optional(),
    show_stat_nominations: z.boolean().optional(),
    show_stat_votes: z.boolean().optional(),
    show_stat_questions: z.boolean().optional(),
    show_stat_fans: z.boolean().optional(),
    show_top_nominees: z.boolean().optional(),
    show_activity_feed: z.boolean().optional(),
    activity_feed_speed: z.number().optional(),
    show_topics_questions: z.boolean().optional(),
    show_top_fans: z.boolean().optional(),
    hero_sections: z.array(heroSectionSchema).optional(),
  })
  .passthrough();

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

const similarPodSchema = z
  .object({
    slug: z.string().min(1),
    name: z.string().optional(),
    description: z.string().optional(),
    image_url: z.string().optional(),
    host: z.string().optional(),
  })
  .strict();

const spotlightDataSchema = z
  .object({
    insights: z.array(z.object({ text: z.string(), tags: z.array(z.string()) }).strict()),
    unansweredQuestions: z.array(z.object({ text: z.string() }).strict()),
  })
  .strict();

// Full page_config shape (all keys optional — page_config rows are sparse).
export const PodcastPageConfigSchema = z
  .object({
    hero: heroSchema.optional(),
    sections: z.array(pageSectionSchema).max(40).optional(),
    featured_episode_guids: z.array(z.string()).optional(),
    // Snapshot of an RSS episode — kept permissive (the feed shape varies).
    featured_episode_snapshot: z.record(z.unknown()).nullable().optional(),
    page_variant: z.string().nullable().optional(),
    spotlight_data: spotlightDataSchema.optional(),
    similar_pods: z.array(similarPodSchema).max(20).optional(),
    pledge_enabled: z.boolean().optional(),
    pledge_amounts: z.array(z.number().int()).optional(),
    pledge_description: z.string().nullable().optional(),
    boost_enabled: z.boolean().optional(),
    // Parity with nomination: hide the page from non-admins (SSR notFound).
    hidden: z.boolean().optional(),
    // Admin-hub share-image overrides. Declared here because this schema is
    // `.strict()`: without it the first layout save on a page that carries an
    // override rejects the WHOLE config, not just the key it does not know.
    share_overrides: ShareOverridesSchema.optional(),
  })
  .strict();

// A patch = any subset of the known top-level keys (used by the `merge` write
// action). `.strict()` already rejects unknown keys; the schema is all-optional.
export const PodcastPageConfigPatchSchema = PodcastPageConfigSchema;

export type PodcastPageConfigInput = z.infer<typeof PodcastPageConfigSchema>;
