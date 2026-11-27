import type { ZodType } from "zod";
// Relative import (not the @/ alias) so the file resolves identically under the
// Next bundler AND the worker's tsx runtime, which does not resolve tsconfig paths.
import {
  WhyThisMattersSchema,
  TopicsQuestionsSchema,
  EmbeddedMediaSchema,
  UpdatesSchema,
  CatalystsSchema,
  PodcastDescriptionSchema,
  PodcastHostSocialsSchema,
  PodcastSimilarPodsSchema,
  SpeakerBioSchema,
  SpeakerSocialsSchema,
  TAXONOMY_SCHEMAS,
  EpisodeTaxonomySchema,
  CampaignLiteOverviewSchema,
  PollProbeSchema,
  PollGenerateSchema,
} from "../schemas/seeding";
import { SpeakerNamingSchema, SpeakerTiebreakSchema, IdentifyPickSchema } from "../schemas/podcast-index/speakers";
import type { TaxonomySurface } from "./taxonomy";

export type PromptKey =
  | "nomination.why_this_matters"
  | "nomination.topics_questions"
  | "nomination.embedded_media"
  | "nomination.updates"
  | "nomination.catalysts"
  | "nomination.tags"
  | "podcast.description"
  | "podcast.categories"
  | "podcast.host_and_socials"
  | "podcast.similar_podcasts"
  | "podcast.clips_highlights"
  | "podcast.deep_dives"
  | "podcast.topics_questions"
  | "podcast.episode_taxonomy"
  | "speaker.bio"
  | "speaker.categories"
  | "speaker.socials"
  | "speaker.embedded_media"
  | "campaign.liteOverview"
  | "polls.trending_probe"
  | "polls.generate"
  | "episode.speakers"
  | "speakers.resolve_tiebreak"
  | "speakers.identify_pick";

export interface PromptRegistryEntry {
  outputSchema: ZodType;
  declaredVars: string[];
  /**
   * Which taxonomy surface's caps and guidance this prompt should be given, for
   * prompts that ask for categories/tags. Lives here rather than in a parallel
   * promptKey→surface map so there is one registry: hydrateVariables reads it to
   * resolve {{taxonomy_guidance}}.
   *
   * Note it is NOT always the prompt's own prefix — the two *.topics_questions
   * prompts carry per-ITEM taxonomy, so they take the `topic` surface (2 categories)
   * rather than podcast's or nomination's.
   */
  taxonomySurface?: TaxonomySurface;
  /**
   * A short research question for the grounded first call of a two-call
   * generation (ops-runner services/structured). Gemini makes zero Google
   * searches when the same call carries an output spec (measured 2026-08-18,
   * see services/webPeopleSearch/provider.ts), so the question is sent alone
   * and the formatting prompt runs second. Tokens must be a subset of
   * declaredVars. Kept in code, not the admin prompt editor, so it stays short.
   */
  researchBrief?: string;
}

export const promptRegistry: Record<PromptKey, PromptRegistryEntry> = {
  // Every nomination prompt also takes `campaign_context` — the researched Airtable
  // block (why-now hook, conversation angles, news/public-demand evidence). It is
  // allowEmpty because only the campaign-activate path has an Airtable record; the
  // admin Seeding modal passes nothing and the templates say the section may be
  // empty. Without it the model had a name and a podcast to work from and invented a
  // plausible-but-wrong rationale in staging.
  "nomination.why_this_matters": {
    outputSchema: WhyThisMattersSchema,
    declaredVars: ["podcast_name", "nominee_name", "campaign_context"],
  },
  // Per-ITEM categories/tags: each topic carries its own, so this takes the `topic`
  // surface (2 categories) rather than nomination's zero. See PromptRegistryEntry.
  "nomination.topics_questions": {
    outputSchema: TopicsQuestionsSchema,
    declaredVars: ["podcast_name", "nominee_name", "campaign_context", "category_registry", "taxonomy_guidance"],
    taxonomySurface: "topic",
  },
  // These three identify the guest to the model, so they take the composed
  // `guest_identity` block (name + X handle + website + Wikidata) instead of a bare
  // `x_handle`. A bare handle rendered as "(@)" for an X-less guest and turned
  // instructions like "posts about @{{x_handle}}" into "posts about @".
  "nomination.embedded_media": {
    outputSchema: EmbeddedMediaSchema,
    declaredVars: ["podcast_name", "podcast_description", "nominee_name", "guest_identity", "campaign_context"],
  },
  "nomination.updates": {
    outputSchema: UpdatesSchema,
    declaredVars: ["podcast_name", "podcast_description", "nominee_name", "guest_identity", "campaign_context"],
  },
  "nomination.catalysts": {
    outputSchema: CatalystsSchema,
    declaredVars: ["podcast_name", "podcast_description", "nominee_name", "guest_identity", "campaign_context", "catalyst_kind_instruction"],
    researchBrief:
      "Who could amplify a podcast conversation between {{nominee_name}} and {{podcast_name}}? Search for 8 to 12 people and organizations with X accounts who cover this guest's work or this show's subject. For each, give their name, their X handle, and why they would care.",
  },
  // TAGS ONLY — named `nomination.tags`, not `nomination.taxonomy`, because that is
  // literally all it returns. A nomination's categories are derived on read from
  // podcast ∩ guest (resolveNominationCategories) and are never stored, so the schema
  // for this surface rejects categories outright. The derived set IS passed in as
  // {{nomination_categories}} so the model can write tags that complement the broad
  // framing instead of restating it.
  "nomination.tags": {
    outputSchema: TAXONOMY_SCHEMAS.nomination,
    declaredVars: ["podcast_name", "nominee_name", "nomination_categories", "campaign_context", "taxonomy_guidance"],
    taxonomySurface: "nomination",
  },
  // --- Podcast surface (no nominee; podcast-level vars only) ---
  "podcast.description": {
    outputSchema: PodcastDescriptionSchema,
    declaredVars: ["podcast_name", "podcast_description"],
  },
  // Returns categories AND tags (see schemas/seeding/taxonomy.ts). The key keeps its
  // original name deliberately: renaming it would have to rewrite the live
  // ai_prompts row's primary key, and a deploy where the app asks for
  // `podcast.taxonomy` before the migration lands would 404 every generation. The
  // section's admin-facing label carries the accurate name instead.
  "podcast.categories": {
    outputSchema: TAXONOMY_SCHEMAS.podcast,
    // category_registry is the domain-grouped taxonomy block injected into the
    // prompt so the model only picks canonical slugs. taxonomy_guidance is the
    // shared categories-vs-tags + restraint block, with this surface's caps
    // interpolated. Both resolve with no DB hit.
    declaredVars: ["podcast_name", "podcast_description", "category_registry", "taxonomy_guidance"],
    taxonomySurface: "podcast",
  },
  "podcast.host_and_socials": {
    outputSchema: PodcastHostSocialsSchema,
    declaredVars: ["podcast_name", "podcast_description"],
  },
  "podcast.similar_podcasts": {
    outputSchema: PodcastSimilarPodsSchema,
    // candidate_podcasts is the DB-sourced list of real dLogos shows the model
    // must pick from (so result slugs resolve to real pages) — see
    // services/seeding/candidatePodcasts.ts.
    declaredVars: ["podcast_name", "podcast_description", "candidate_podcasts"],
  },
  "podcast.clips_highlights": {
    outputSchema: EmbeddedMediaSchema,
    declaredVars: ["podcast_name", "podcast_description"],
  },
  "podcast.deep_dives": {
    outputSchema: EmbeddedMediaSchema,
    declaredVars: ["podcast_name", "podcast_description"],
  },
  "podcast.topics_questions": {
    outputSchema: TopicsQuestionsSchema,
    declaredVars: ["podcast_name", "podcast_description", "category_registry", "taxonomy_guidance"],
    taxonomySurface: "topic",
  },
  /**
   * Per-episode taxonomy for the show's latest episodes, classified in ONE generation.
   *
   * Named for what it returns rather than following the `podcast.categories` /
   * `speaker.categories` precedent, which both return tags too — same choice as
   * `nomination.tags`. A new key costs nothing to name accurately; renaming an existing
   * one would rewrite a live ai_prompts row's key.
   *
   * Takes the `topic` surface (2 categories / 3 tags), not `podcast`: these caps apply
   * to each episode individually, and a single episode is a narrower subject than the
   * show — the same reason the two *.topics_questions prompts use it.
   */
  "podcast.episode_taxonomy": {
    outputSchema: EpisodeTaxonomySchema,
    declaredVars: [
      "podcast_name",
      "podcast_description",
      "latest_episodes",
      "category_registry",
      "taxonomy_guidance",
    ],
    taxonomySurface: "topic",
  },
  // --- Speaker surface (public-figure profile page; no podcast) ---
  "speaker.bio": {
    outputSchema: SpeakerBioSchema,
    // speaker_bio = the speaker's existing bio (context for a rewrite; "(no
    // existing bio)" when blank). speaker_context = a compact grounding block
    // (follower count, website, wiki/AI research) so the model doesn't invent.
    declaredVars: ["speaker_name", "speaker_bio", "speaker_context"],
  },
  // Named `speaker.categories` to match the podcast surface's existing key rather than
  // `speaker.taxonomy`, even though both return categories AND tags — one convention
  // across surfaces beats a more accurate name on only the newer half.
  "speaker.categories": {
    outputSchema: TAXONOMY_SCHEMAS.speaker,
    // speaker_context is the same compact grounding block speaker.bio uses (follower
    // count, website, wiki/AI research). Classifying a person from a bare name invites
    // the model to guess at who they are, so the grounding is not optional here.
    declaredVars: ["speaker_name", "speaker_bio", "speaker_context", "category_registry", "taxonomy_guidance"],
    taxonomySurface: "speaker",
  },
  "speaker.socials": {
    outputSchema: SpeakerSocialsSchema,
    declaredVars: ["speaker_name", "speaker_website", "speaker_socials"],
  },
  // ── Polls ───────────────────────────────────────────────────────────────
  // Stage 1: is anything actually happening to this subject? Grounded via the
  // canonical {type:"web_search"} tool marker on the ai_prompts row, which the
  // google provider maps to Google Search grounding. `has_news:false` is a real
  // answer — the runner SKIPS the candidate rather than inventing news for it.
  "polls.trending_probe": {
    outputSchema: PollProbeSchema,
    declaredVars: ["subject_name", "subject_type", "subject_context", "freshness_days"],
  },
  // Stage 2: write the poll from stage 1's sources, in the archetype the runner
  // chose. category_registry is the same slug block the taxonomy prompts use, so
  // the model only ever sees slugs that will survive validation.
  "polls.generate": {
    outputSchema: PollGenerateSchema,
    declaredVars: [
      "subject_name",
      "subject_type",
      "subject_context",
      "news_summary",
      "news_items",
      "archetype_instruction",
      "option_pool",
      "category_registry",
      "banned_shapes",
    ],
  },
  "speaker.embedded_media": {
    // Reuses the embedded-media output shape (items:[{url, description}]) — the
    // speaker "What People Are Saying" section stores rows in podcast_embedded_media
    // with show_on_speaker=true (podcast_id NULL, keyed by nominee_profile_id).
    outputSchema: EmbeddedMediaSchema,
    // `guest_identity`, not a bare `x_handle`: this prompt hunts for social posts
    // ABOUT the speaker, which is exactly the search that silently returned nothing
    // when the handle was empty.
    declaredVars: ["speaker_name", "guest_identity"],
  },
  // --- Campaign surface (Lite-tier Linear project overview) ---
  // Same campaign_context reasoning as the nomination prompts above: grounds "why this
  // campaign"/"the goal" in the researched Airtable row instead of inventing a rationale
  // from just a name and a podcast. The situational sections (guardrails/debate spine/
  // proof threshold) are genuinely optional — see CampaignLiteOverviewSchema.
  "campaign.liteOverview": {
    outputSchema: CampaignLiteOverviewSchema,
    declaredVars: ["podcast_name", "nominee_name", "campaign_context"],
  },
  // ── Podcast index (ops-runner index process, spec §6.2). Not seeding
  // sections: no review flow, no hydrateVariables; the speakers job builds
  // every variable itself. Rows seeded by 20261015100000.
  "episode.speakers": {
    outputSchema: SpeakerNamingSchema,
    declaredVars: ["podcast_name", "episode_title", "episode_description", "candidates", "labels", "opening", "samples"],
  },
  "speakers.resolve_tiebreak": {
    outputSchema: SpeakerTiebreakSchema,
    declaredVars: ["name", "descriptor", "evidence", "show_name", "episode_title", "option_a", "option_b"],
  },
  "speakers.identify_pick": {
    outputSchema: IdentifyPickSchema,
    declaredVars: ["name", "descriptor", "show_name", "episode_title", "people"],
  },
};

export function isPromptKey(key: string): key is PromptKey {
  return Object.prototype.hasOwnProperty.call(promptRegistry, key);
}
