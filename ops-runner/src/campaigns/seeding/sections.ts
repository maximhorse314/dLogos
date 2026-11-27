// Native counterpart to the app's constants/seedSectionRegistry.ts, scoped to just
// what campaign-ops needs: the 15 AI-generatable sections' table/action/formatRows.
// Deliberately does NOT port `buildWriteOps` — that function reconciles an admin's
// review-UI edit queue (OpsQueue) into WriteOps, a step campaign-ops has no
// equivalent of (it writes the LLM's output straight to the DB, no human review).
// `formatRows` here is the ONLY generation-output → rows mapper: the app's unused
// copy was removed (2026-10-01), and the admin flows write through buildWriteOps.

import { WhyThisMattersSchema, TopicsQuestionsSchema, EmbeddedMediaSchema, UpdatesSchema, CatalystsSchema, PodcastDescriptionSchema, PodcastHostSocialsSchema, PodcastSocialLinkSchema, PodcastSimilarPodsSchema, SpeakerBioSchema, SpeakerSocialsSchema, TAXONOMY_SCHEMAS, EpisodeTaxonomySchema } from "@/schemas/seeding";
import { cleanSources, profileSocialLinkWriteSchema } from "@/schemas/admin-ops";
import { filterToValidCategorySlugs, sanitizeTopicTaxonomy } from "@/constants/categories";
import { filterToValidTags, TAXONOMY_CAPS } from "@/constants/taxonomy";
import { type PromptKey } from "@/constants/ai_prompt_registry";
import { callService } from "@/lib/services/callService";
import { addCatalysts, draftOfItem, type CatalystDraft } from "@/services/catalysts";

/**
 * The write context for `formatRows`. Deliberately carries NO x_handle: nominee
 * and speaker identity is the profile id, and every nominee-scoped table's
 * handle column is filled in by a BEFORE trigger
 * (`tg_sync_content_nominee_profile` / `tg_sync_topic_speaker_profile`) which
 * derives it from the profile — NULL when the nominee has no X account.
 *
 * So we write the profile id and let the DB derive the handle. Sending both would
 * force the trigger's "they must agree" branch, turning any stale handle into a
 * hard write failure for no benefit. (Hydration still needs the handle for prompt
 * variables — that's `SeedContext` in ./hydrateVariables, a separate concern.)
 */
export interface SeedWriteCtx {
  /** Podcast/nomination surfaces — the podcasts row. Absent for speaker. */
  podcast_id?: string;
  /** The nominee/speaker's profiles row id — the speaker surface's bio/socials
   *  UPDATE match, and (for nomination surfaces) the nominee_profile_id/
   *  speaker_profile_id FK value written to the nomination-content tables. */
  profile_id?: string;
  attribution_id: string;
}

export interface CampaignSeedSection {
  promptKey: PromptKey;
  table: string;
  /**
   * `merge` shallow-merges the formatted row (minus `id`) into a JSONB column —
   * currently `podcasts.page_config`, whose top-level keys are split across
   * several sections, so a plain `update` would clobber the siblings. Like
   * `update`, a merge section's `formatRows` returns exactly ONE row shaped
   * `{ id, ...patch }`.
   *
   * `service` writes through the feature's own service (`write`), not the generic executor: the
   * table has one rule for adding a row that every writer shares (catalysts: `addCatalysts`).
   */
  action: "insert" | "upsert" | "update" | "merge" | "service";
  onConflict?: string;
  /** Upsert only: skip conflicting rows instead of overwriting them (add-only writers). */
  ignoreDuplicates?: boolean;
  scope: "podcast" | "nomination" | "speaker";
  formatRows: (data: unknown, ctx: SeedWriteCtx) => Record<string, unknown>[];
  /** `service` only: writes `formatRows`'s rows. */
  write?: (rows: Record<string, unknown>[], ctx: SeedWriteCtx) => Promise<void>;
}

/** Guards the episode ids the model echoes back before they become a write `match`.
 *  The episodes policy allows matching on `id`, so an id we did not send must not
 *  reach the DB — see episode_taxonomy's formatRows. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function inferAssetTypeFromUrl(url: string): "media" | "link" {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes("x.com") || host.includes("twitter.com")) return "media";
    if (host.includes("youtube.com") || host.includes("youtu.be")) return "media";
    return "link";
  } catch {
    return "link";
  }
}

type SimilarPodOut = { slug: string; name?: string; description?: string; image_url?: string; host?: string };
function mapSimilarPods(raw: unknown): SimilarPodOut[] {
  if (!Array.isArray(raw)) return [];
  const out: SimilarPodOut[] = [];
  for (const item of raw) {
    const o = item as { slug?: unknown; name?: unknown; reason?: unknown; description?: unknown };
    const slug = (typeof o.slug === "string" ? o.slug : "").trim();
    if (!slug) continue;
    const name = typeof o.name === "string" && o.name.trim() ? o.name : undefined;
    const blurb = typeof o.reason === "string" && o.reason.trim() ? o.reason : undefined;
    out.push({ slug, ...(name ? { name } : {}), ...(blurb ? { description: blurb } : {}) });
    if (out.length >= 20) break;
  }
  return out;
}

type SocialLinkOut = { name: string; url: string; platform?: string; custom_icon_url?: string };
function cleanSocialLinks(raw: unknown): SocialLinkOut[] {
  if (!Array.isArray(raw)) return [];
  const out: SocialLinkOut[] = [];
  for (const item of raw) {
    const parsed = PodcastSocialLinkSchema.safeParse(item);
    if (parsed.success) {
      const d = parsed.data;
      out.push({
        name: d.name,
        url: d.url,
        ...(d.platform ? { platform: d.platform } : {}),
        ...(d.custom_icon_url ? { custom_icon_url: d.custom_icon_url } : {}),
      });
    }
    if (out.length >= 10) break;
  }
  return out;
}

function cleanProfileSocialLinks(raw: unknown): { name: string; url: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { name: string; url: string }[] = [];
  for (const item of raw) {
    const parsed = profileSocialLinkWriteSchema.safeParse(item);
    if (parsed.success) out.push({ name: parsed.data.name, url: parsed.data.url });
    if (out.length >= 12) break;
  }
  return out;
}

function embeddedMediaRows(
  data: unknown,
  ctx: SeedWriteCtx,
  flags: { show_on_podcast: boolean; show_on_speaker: boolean; show_on_nomination: boolean },
  // Named rather than positional: the podcast/nomination/speaker variants differ
  // only in which of these is null, and a run of bare positional nulls is exactly
  // how the wrong column ends up set.
  opts: { podcastId: string | null; nomineeProfileId?: string | null; assetType?: "media" | "link" },
): Record<string, unknown>[] {
  const d = EmbeddedMediaSchema.parse(data);
  const approved_at = new Date().toISOString();
  return d.items.map((m, idx) => ({
    podcast_id: opts.podcastId,
    nominee_profile_id: opts.nomineeProfileId ?? null,
    asset_url: m.url,
    description: m.description,
    order: idx,
    status: "approved",
    asset_type: opts.assetType ?? inferAssetTypeFromUrl(m.url),
    ...flags,
    creator_id: ctx.attribution_id,
    approver_id: ctx.attribution_id,
    approved_at,
  }));
}

export const CAMPAIGN_SEED_SECTIONS: Record<string, CampaignSeedSection> = {
  // --- Nomination surface ---
  why_this_matters: {
    promptKey: "nomination.why_this_matters",
    scope: "nomination",
    table: "podcast_nomination_metadata",
    action: "upsert",
    onConflict: "podcast_id,nominee_profile_id",
    formatRows: (data, ctx) => {
      const d = WhyThisMattersSchema.parse(data);
      return [{
        podcast_id: ctx.podcast_id,
        nominee_profile_id: ctx.profile_id,
        why_this_matters: d.why_this_matters,
        sources: cleanSources(d.sources),
      }];
    },
  },
  topics_questions: {
    promptKey: "nomination.topics_questions",
    scope: "nomination",
    table: "topics",
    action: "insert",
    formatRows: (data, ctx) => {
      const d = TopicsQuestionsSchema.parse(data);
      return d.items.map((it) => ({
        type: it.type,
        title: it.title,
        description: it.description ?? null,
        podcast_id: ctx.podcast_id,
        speaker_profile_id: ctx.profile_id,
        creator_id: ctx.attribution_id,
        source: "ai",
        ...sanitizeTopicTaxonomy(it),
      }));
    },
  },
  nomination_tags: {
    promptKey: "nomination.tags",
    scope: "nomination",
    table: "podcast_nomination_metadata",
    action: "upsert",
    onConflict: "podcast_id,nominee_profile_id",
    formatRows: (data, ctx) => {
      const d = TAXONOMY_SCHEMAS.nomination.parse(data);
      // No `categories` key: the schema rejects them for this surface, and the column
      // does not exist — a nomination's categories are derived on read.
      return [{
        podcast_id: ctx.podcast_id,
        nominee_profile_id: ctx.profile_id,
        tags: filterToValidTags(d.tags, TAXONOMY_CAPS.nomination.maxTags),
      }];
    },
  },
  embedded_media: {
    promptKey: "nomination.embedded_media",
    scope: "nomination",
    table: "podcast_embedded_media",
    action: "insert",
    formatRows: (data, ctx) =>
      embeddedMediaRows(
        data,
        ctx,
        { show_on_podcast: false, show_on_speaker: false, show_on_nomination: true },
        { podcastId: ctx.podcast_id ?? null, nomineeProfileId: ctx.profile_id ?? null },
      ),
  },
  updates: {
    promptKey: "nomination.updates",
    scope: "nomination",
    table: "nomination_updates",
    action: "insert",
    formatRows: (data, ctx) => {
      const d = UpdatesSchema.parse(data);
      return d.updates.map((u) => ({
        podcast_id: ctx.podcast_id,
        nominee_profile_id: ctx.profile_id,
        title: u.title ? u.title : null,
        content: u.content,
        author_id: ctx.attribution_id,
      }));
    },
  },
  catalysts: {
    promptKey: "nomination.catalysts",
    scope: "nomination",
    table: "nomination_catalysts",
    // Add-only through the catalysts core: a campaign re-seed never overwrites an admin's catalyst,
    // and never adds a second row for someone already listed.
    action: "service",
    formatRows: (data, ctx) => {
      const d = CatalystsSchema.parse(data);
      return d.catalysts.map((c, idx) => ({ ...draftOfItem(c, { displayOrder: idx, createdBy: ctx.attribution_id }) }));
    },
    write: async (rows, ctx) => {
      await callService(addCatalysts, { podcastId: ctx.podcast_id as string, nomineeProfileId: ctx.profile_id as string, drafts: rows as unknown as CatalystDraft[] });
    },
  },

  // --- Podcast surface ---
  description: {
    promptKey: "podcast.description",
    scope: "podcast",
    table: "podcasts",
    action: "update",
    formatRows: (data, ctx) => {
      const d = PodcastDescriptionSchema.parse(data);
      return [{ id: ctx.podcast_id, description: d.description }];
    },
  },
  categories: {
    promptKey: "podcast.categories",
    scope: "podcast",
    table: "podcasts",
    action: "update",
    formatRows: (data, ctx) => {
      const d = TAXONOMY_SCHEMAS.podcast.parse(data);
      return [{
        id: ctx.podcast_id,
        categories: filterToValidCategorySlugs(d.categories),
        tags: filterToValidTags(d.tags, TAXONOMY_CAPS.podcast.maxTags),
      }];
    },
  },
  // The only MULTI-ROW `update` section: formatRows returns one row per episode, and
  // runCampaignSeeding maps every row to its own addressable UPDATE op.
  //
  // The batch the model was shown is not trusted to come back intact — a returned
  // episode_id is only written if it is a UUID, so a hallucinated or mangled id is
  // dropped rather than becoming a `match` that silently hits nothing (or, worse, a
  // real episode of another show). Duplicates collapse to the first mention.
  episode_taxonomy: {
    promptKey: "podcast.episode_taxonomy",
    scope: "podcast",
    table: "episodes",
    action: "update",
    formatRows: (data) => {
      const d = EpisodeTaxonomySchema.parse(data);
      const seen = new Set<string>();
      const rows: Record<string, unknown>[] = [];
      for (const item of d.episodes) {
        const id = item.episode_id.trim();
        if (!UUID_RE.test(id) || seen.has(id)) continue;
        seen.add(id);
        rows.push({ id, ...sanitizeTopicTaxonomy(item) });
      }
      return rows;
    },
  },
  // Social links only. Hosts are podcast_hosts links to profiles that an admin adds
  // (AI host seeding is off), so a generation's `hosts` are not written.
  host_and_socials: {
    promptKey: "podcast.host_and_socials",
    scope: "podcast",
    table: "podcasts",
    action: "update",
    formatRows: (data, ctx) => {
      const d = PodcastHostSocialsSchema.parse(data);
      return [{ id: ctx.podcast_id, social_links: cleanSocialLinks(d.social_links) }];
    },
  },
  similar_podcasts: {
    promptKey: "podcast.similar_podcasts",
    scope: "podcast",
    table: "podcasts",
    // MERGE, not update: `similar_pods` is not a podcasts column — it is a
    // top-level key inside the `podcasts.page_config` JSONB (which is also where
    // services/seeding missingPodcastSections looks for it, and where the app's
    // seedSectionRegistry writes it). As `update` this section wrote a
    // non-existent column and failed validation on every activation.
    action: "merge",
    formatRows: (data, ctx) => {
      const d = PodcastSimilarPodsSchema.parse(data);
      return [{ id: ctx.podcast_id, similar_pods: mapSimilarPods(d.similar_pods) }];
    },
  },
  podcast_topics_questions: {
    promptKey: "podcast.topics_questions",
    scope: "podcast",
    table: "topics",
    action: "insert",
    formatRows: (data, ctx) => {
      const d = TopicsQuestionsSchema.parse(data);
      return d.items.map((it) => ({
        type: it.type,
        title: it.title,
        description: it.description ?? null,
        podcast_id: ctx.podcast_id,
        speaker_x_handle: null,
        creator_id: ctx.attribution_id,
        source: "ai",
        ...sanitizeTopicTaxonomy(it),
      }));
    },
  },
  clips_highlights: {
    promptKey: "podcast.clips_highlights",
    scope: "podcast",
    table: "podcast_embedded_media",
    action: "insert",
    formatRows: (data, ctx) =>
      embeddedMediaRows(data, ctx, { show_on_podcast: true, show_on_speaker: false, show_on_nomination: false }, { podcastId: ctx.podcast_id ?? null, assetType: "media" }),
  },
  deep_dives: {
    promptKey: "podcast.deep_dives",
    scope: "podcast",
    table: "podcast_embedded_media",
    action: "insert",
    formatRows: (data, ctx) =>
      embeddedMediaRows(data, ctx, { show_on_podcast: true, show_on_speaker: false, show_on_nomination: false }, { podcastId: ctx.podcast_id ?? null, assetType: "link" }),
  },

  // --- Speaker surface ---
  speaker_bio: {
    promptKey: "speaker.bio",
    scope: "speaker",
    table: "profiles",
    action: "update",
    formatRows: (data, ctx) => {
      const d = SpeakerBioSchema.parse(data);
      return [{ id: ctx.profile_id, bio: d.bio }];
    },
  },
  speaker_categories: {
    promptKey: "speaker.categories",
    scope: "speaker",
    table: "profiles",
    action: "update",
    formatRows: (data, ctx) => {
      const d = TAXONOMY_SCHEMAS.speaker.parse(data);
      return [{
        id: ctx.profile_id,
        categories: filterToValidCategorySlugs(d.categories),
        tags: filterToValidTags(d.tags, TAXONOMY_CAPS.speaker.maxTags),
      }];
    },
  },
  speaker_socials: {
    promptKey: "speaker.socials",
    scope: "speaker",
    table: "profiles",
    action: "update",
    formatRows: (data, ctx) => {
      const d = SpeakerSocialsSchema.parse(data);
      return [{ id: ctx.profile_id, social_links: cleanProfileSocialLinks(d.items) }];
    },
  },
  speaker_embedded_media: {
    promptKey: "speaker.embedded_media",
    scope: "speaker",
    table: "podcast_embedded_media",
    action: "insert",
    formatRows: (data, ctx) =>
      embeddedMediaRows(
        data,
        ctx,
        { show_on_podcast: false, show_on_speaker: true, show_on_nomination: false },
        // Speaker media is podcast-agnostic: keyed by the speaker profile alone.
        { podcastId: null, nomineeProfileId: ctx.profile_id ?? null },
      ),
  },
};

export function getCampaignSeedSection(sectionId: string): CampaignSeedSection | undefined {
  return Object.prototype.hasOwnProperty.call(CAMPAIGN_SEED_SECTIONS, sectionId)
    ? CAMPAIGN_SEED_SECTIONS[sectionId]
    : undefined;
}
