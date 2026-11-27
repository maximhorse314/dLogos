// Finalizes the prompt variables map for a section's generation, entirely inside
// ops-runner: the caller passes only identifying context (podcast_id / x_handle /
// profile_id) — nothing is pre-hydrated or sent in from outside. Each declared var
// (constants/ai_prompt_registry.ts, shared) names a resolver that declares which
// data SOURCE it needs (`podcast` row, nominee `profile` row, or neither); we fetch
// ONLY the sources some declared var actually needs. The rows come from the app's
// seeding service (services/seeding: getSeedPodcast, getSeedProfile, listSeedEpisodes,
// listCandidatePodcasts); the resolvers that turn them into prompt text live here.

import { callService } from "@/lib/services/callService";
import { resolvePerson } from "@/services/profiles";
import {
  formatCandidatePodcasts,
  getSeedPodcast,
  getSeedProfile,
  listCandidatePodcasts,
  listSeedEpisodes,
  type CandidatePodcast,
  type SeedEpisodeRow as EpisodeRow,
  type SeedPodcastRow as PodcastRow,
  type SeedProfileRow as ProfileRow,
} from "@/services/seeding";
import { promptRegistry, type PromptKey } from "@/constants/ai_prompt_registry";
import { formatCategorySlugRegistryForPrompt, resolveNominationCategories, getCategoryLabel } from "@/constants/categories";
import { formatTaxonomyGuidanceForPrompt } from "@/constants/taxonomy";
import { formatCampaignContext } from "./campaignContext";

export interface SeedContext {
  /** Podcast/nomination surfaces. Absent for speaker sections. */
  podcast_id?: string;
  /** Nominee/speaker handle ("@lower" or bare); "" when not applicable. */
  x_handle: string;
  /** Speaker surface — the profiles row id (bio/socials are keyed by it). */
  profile_id?: string;
  /**
   * RAW Airtable NOMINATIONS fields. Present ONLY on the campaign-activate path — the
   * admin Seeding modal has no Airtable record, so this is always optional.
   *
   * Passed RAW, not pre-composed, because the block is now selected PER SECTION
   * (see ./campaignContext): catalysts want segment/channel analysis, embedded_media
   * wants demand evidence, and neither wants the other. A single pre-formatted string
   * cannot vary by prompt.
   */
  campaign_fields?: Record<string, unknown>;
  /**
   * Which catalyst kinds to generate — "nomination.catalysts" only. Controls
   * the {{catalyst_kind_instruction}} prompt token. Undefined/omitted means
   * ["person"] (people-only) — see RunCampaignSeedingInput.catalystKinds,
   * which is the only real caller of this field.
   */
  catalyst_kinds?: ("person" | "org")[];
}

export function normalizeHandle(handle: string): string {
  const trimmed = handle.trim().toLowerCase();
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

type Source = "podcast" | "profile" | "candidates" | "episodes";

interface ResolverInput {
  /** The section being hydrated — campaign_context selects its fields by this. */
  promptKey: PromptKey;
  podcast: PodcastRow | null;
  profile: ProfileRow | null;
  candidates: CandidatePodcast[];
  episodes: EpisodeRow[];
  context: SeedContext;
}

interface VarResolver {
  needs: Source[];
  resolve: (i: ResolverInput) => string;
  /** Allowed to resolve to "" without tripping the declared-vars-must-be-non-empty
   *  check below — x_handle legitimately has no value for an X-less nominee. */
  allowEmpty?: boolean;
}

const VARIABLE_RESOLVERS: Record<string, VarResolver> = {
  podcast_name: {
    needs: ["podcast"],
    resolve: ({ podcast }) => (podcast?.name ?? "").trim(),
  },
  podcast_description: {
    needs: ["podcast"],
    resolve: ({ podcast }) => (podcast?.description ?? "").trim() || "(no description available)",
  },
  podcast_categories: {
    needs: ["podcast"],
    resolve: ({ podcast }) => (podcast?.categories ?? []).filter(Boolean).join(", ") || "(none)",
  },
  podcast_host: {
    needs: ["podcast"],
    resolve: ({ podcast }) => (podcast?.host ?? "").trim() || "(unknown)",
  },
  nominee_name: {
    needs: ["profile"],
    resolve: ({ profile }) => [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim(),
  },
  speaker_name: {
    needs: ["profile"],
    resolve: ({ profile, context }) => speakerName(profile, context),
  },
  speaker_bio: {
    needs: ["profile"],
    resolve: ({ profile }) => (profile?.bio ?? "").trim() || "(no existing bio)",
  },
  speaker_website: {
    needs: ["profile"],
    resolve: ({ profile }) => (profile?.website ?? "").trim() || "(none)",
  },
  speaker_socials: {
    needs: ["profile"],
    resolve: ({ profile }) => formatExistingSocials(profile?.social_links ?? null) || "(none)",
  },
  speaker_context: {
    needs: ["profile"],
    resolve: ({ profile }) => buildSpeakerContext(profile) || "(none)",
  },
  x_handle: {
    needs: [],
    allowEmpty: true,
    resolve: ({ context }) => context.x_handle.replace(/^@/, "").toLowerCase(),
  },
  /**
   * Everything we know about the guest, as a labelled block for the prompt.
   *
   * This replaced inline `(@{{x_handle}})` identity headers, which rendered as a
   * dangling "(@)" for an X-less guest — and worse, instructions like "posts
   * about @{{x_handle}}" became "posts about @", so the model had nothing to
   * search and correctly returned an empty list.
   *
   * Deliberately NOT allowEmpty: composing returns "" when we know nothing
   * substantive about the guest, which trips the declared-vars check below. That
   * IS the "at least one identity signal required" rule — no extra machinery.
   */
  guest_identity: {
    needs: ["profile"],
    resolve: ({ profile, context }) => formatGuestIdentity(profile, context),
  },
  /**
   * Researched campaign context from the Airtable NOMINATIONS row — the why-now
   * hook, conversation angles, news/public-demand evidence, segments. Grounds the
   * generation in facts instead of letting the model infer a guest's expertise from
   * their name (which produced a confidently wrong "why this matters" in staging).
   *
   * allowEmpty: the admin Seeding modal has no Airtable record, and a campaign row
   * may legitimately have none of these fields filled in. Every template using it
   * states the section may be empty.
   */
  campaign_context: {
    needs: [],
    allowEmpty: true,
    resolve: ({ context, promptKey }) => formatCampaignContext(context.campaign_fields, promptKey),
  },
  category_registry: {
    needs: [],
    resolve: () => formatCategorySlugRegistryForPrompt(),
  },
  /**
   * The show's most recent episodes as an id-labelled block, for the per-episode
   * taxonomy prompt.
   *
   * The id is printed on its own line per episode because the model must echo it back
   * verbatim — it is what the write step matches rows on. Descriptions are truncated:
   * some feeds put an entire show-notes page (with sponsor copy and links) in every
   * episode's description, and six of those would crowd out the instructions.
   *
   * NOT allowEmpty: a show whose episodes have not synced yet has nothing to classify,
   * and the declared-vars check turning that into a hard error is correct — it surfaces
   * as a failed section rather than as a confident classification of nothing.
   */
  latest_episodes: {
    needs: ["episodes"],
    resolve: ({ episodes }) => formatLatestEpisodes(episodes),
  },
  /**
   * The nomination's DERIVED categories (podcast ∩ guest, union on empty, capped) as
   * display labels. Given to the tags prompt as grounding so it writes tags that
   * complement the broad framing rather than restating it — a model told only "write 3
   * specific tags" with no idea what the categories already cover tends to produce
   * near-synonyms of them.
   */
  nomination_categories: {
    needs: ["podcast", "profile"],
    allowEmpty: true,
    resolve: ({ podcast, profile }) =>
      resolveNominationCategories(podcast?.categories ?? [], profile?.categories ?? [])
        .map(getCategoryLabel)
        .join(", "),
  },
  /**
   * The shared categories-vs-tags + restraint block, with this prompt's own caps
   * interpolated. The surface comes from the prompt registry entry rather than from
   * the key's prefix, because the *.topics_questions prompts carry per-ITEM taxonomy
   * and so take the `topic` caps, not their own surface's.
   */
  taxonomy_guidance: {
    needs: [],
    resolve: ({ promptKey }) => {
      const surface = promptRegistry[promptKey]?.taxonomySurface;
      if (!surface) {
        // A prompt declaring {{taxonomy_guidance}} without a taxonomySurface is a
        // registry mistake, not a data problem — fail loudly rather than injecting an
        // empty block and letting the model invent its own limits.
        throw new Error(`hydrateVariables: prompt "${promptKey}" declares taxonomy_guidance but has no taxonomySurface`);
      }
      return formatTaxonomyGuidanceForPrompt(surface);
    },
  },
  candidate_podcasts: {
    needs: ["podcast", "candidates"],
    resolve: ({ candidates }) => formatCandidatePodcasts(candidates),
  },
  catalyst_kind_instruction: {
    needs: [],
    resolve: ({ context }) => formatCatalystKindInstruction(context.catalyst_kinds),
  },
};

function speakerName(profile: ProfileRow | null, context: SeedContext): string {
  const real = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ").trim();
  if (real) return real;
  const custom = (profile?.custom_title ?? "").trim();
  if (custom) return custom;
  const handle = (context.x_handle ?? "").replace(/^@/, "").trim();
  return handle || "this speaker";
}

/** Wikidata description, if the scrape captured one. */
function wikidataDescription(profile: ProfileRow | null): string {
  const wiki = profile?.wikidata_metadata;
  if (!wiki || typeof wiki !== "object") return "";
  const desc = (wiki as { description?: unknown }).description;
  return typeof desc === "string" ? desc.trim() : "";
}

/**
 * Labelled identity block for the guest — name, X handle, website, Wikidata.
 * Returns "" when nothing substantive is known, which makes hydration fail loudly
 * rather than sending the model a prompt it cannot act on.
 *
 * The X-less case states the absence EXPLICITLY ("NONE — do not guess") instead of
 * leaving the field blank: a blank slot invited the model to invent a handle or to
 * silently give up, both of which we saw in practice.
 */
function formatGuestIdentity(profile: ProfileRow | null, context: SeedContext): string {
  const name = speakerName(profile, context);
  const hasRealName = !!name && name !== "this speaker";
  const handle = (context.x_handle ?? "").replace(/^@/, "").trim().toLowerCase();
  const website = (profile?.website ?? "").trim();
  const wiki = wikidataDescription(profile);

  if (!hasRealName && !handle && !website && !wiki) return "";

  const lines: string[] = [];
  if (hasRealName) lines.push(`Name: ${name}`);
  lines.push(
    handle
      ? `X handle: @${handle}`
      : "X handle: NONE — this guest has no X account. Do not guess, invent, or search for one; identify them by name, website, and the notes below.",
  );
  if (website) lines.push(`Website: ${website}`);
  if (wiki) lines.push(`Wikidata summary: ${wiki}`);
  if (typeof profile?.x_follower_count === "number" && profile.x_follower_count > 0) {
    lines.push(`X followers: ${profile.x_follower_count.toLocaleString("en-US")}`);
  }
  return lines.join("\n");
}

function formatExistingSocials(links: ProfileRow["social_links"]): string {
  if (!Array.isArray(links)) return "";
  return links
    .map((l) => {
      const name = (l?.name ?? "").toString().trim();
      const url = (l?.url ?? "").toString().trim();
      if (!url) return "";
      return name ? `${name}: ${url}` : url;
    })
    .filter(Boolean)
    .join("\n");
}

/**
 * Which kinds of catalyst the model should look for, and how to tag them —
 * controllable via RunCampaignSeedingInput.catalystKinds (default ["person"],
 * i.e. people-only) so the org-search capability exists independent of any
 * particular consumer. The "type" field is captured on every catalyst but is
 * NOT persisted to nomination_catalysts (see sections.ts's catalysts.formatRows)
 * and currently has no consumer at all (the Attio catalyst push that used to
 * read it was removed — see docs/tech-debt.md); kept because it's a genuine,
 * Attio-independent content capability for a future consumer.
 */
function formatCatalystKindInstruction(kinds: ("person" | "org")[] | undefined): string {
  const wantPeople = !kinds || kinds.length === 0 || kinds.includes("person");
  const wantOrgs = !!kinds?.includes("org");
  if (wantPeople && wantOrgs) {
    return 'Include a mix of individual people AND organizations/institutions. Tag every catalyst with "type": "person" or "type": "org" accordingly.';
  }
  if (wantOrgs) {
    return 'Focus ONLY on organizations or institutions as catalysts — do not include individual people. Tag every catalyst "type": "org".';
  }
  return 'Focus ONLY on individual people as catalysts — do not include organizations or institutions. Tag every catalyst "type": "person".';
}

/** How many recent episodes the taxonomy prompt classifies in one generation. */
export const LATEST_EPISODES_LIMIT = 6;
/** Per-episode description budget, in characters — see the resolver's note on feeds
 *  that paste a whole show-notes page into every episode. */
const EPISODE_DESCRIPTION_CHARS = 600;

function formatLatestEpisodes(episodes: EpisodeRow[]): string {
  return episodes
    .map((e) => {
      const title = (e.title ?? "").trim() || "(untitled)";
      const description = (e.description ?? "").trim();
      const lines = [`episode_id: ${e.id}`, `title: ${title}`];
      if (description) {
        lines.push(`description: ${description.slice(0, EPISODE_DESCRIPTION_CHARS)}`);
      }
      return lines.join("\n");
    })
    .join("\n\n");
}

function buildSpeakerContext(profile: ProfileRow | null): string {
  if (!profile) return "";
  const lines: string[] = [];
  if (typeof profile.x_follower_count === "number" && profile.x_follower_count > 0) {
    lines.push(`X followers: ${profile.x_follower_count.toLocaleString("en-US")}`);
  }
  const website = (profile.website ?? "").trim();
  if (website) lines.push(`Website: ${website}`);
  const wiki = profile.wikidata_metadata;
  if (wiki && typeof wiki === "object") {
    const desc = (wiki as { description?: unknown }).description;
    if (typeof desc === "string" && desc.trim()) lines.push(`Wikidata: ${desc.trim()}`);
  }
  const research = profile.ai_research;
  if (research && typeof research === "object") {
    const summary = (research as { summary?: unknown }).summary;
    if (typeof summary === "string" && summary.trim()) lines.push(`Research: ${summary.trim().slice(0, 1000)}`);
  }
  return lines.join("\n");
}

export async function hydrateVariables(promptKey: PromptKey, context: SeedContext): Promise<Record<string, string>> {
  const declared = promptRegistry[promptKey].declaredVars;
  const sources = new Set<Source>();
  for (const key of declared) {
    const resolver = VARIABLE_RESOLVERS[key];
    if (!resolver) {
      throw new Error(`[hydrateVariables] no resolver for declared var '${key}' (promptKey=${promptKey})`);
    }
    for (const s of resolver.needs) sources.add(s);
  }

  let podcast: PodcastRow | null = null;
  if (sources.has("podcast")) {
    if (!context.podcast_id) {
      throw new Error("[hydrateVariables] podcast var declared but context has no podcast_id");
    }
    ({ data: podcast } = await callService(getSeedPodcast, { podcastId: context.podcast_id }));
    if (!podcast) {
      throw new Error(`[hydrateVariables] podcast not found for id=${context.podcast_id}`);
    }
    if (!podcast.name) {
      throw new Error(`[hydrateVariables] podcast has no name for id=${context.podcast_id}`);
    }
  }

  let profile: ProfileRow | null = null;
  if (sources.has("profile")) {
    // The admin seed may name the person by handle only (its contract); resolved to the id once, here.
    const profileId = context.profile_id ?? (context.x_handle ? (await callService(resolvePerson, normalizeHandle(context.x_handle))).data?.id : undefined);
    profile = profileId ? (await callService(getSeedProfile, { profileId })).data : null;
    if (!profile) {
      const by = context.profile_id ? `id=${context.profile_id}` : `x_handle=${context.x_handle}`;
      throw new Error(`[hydrateVariables] profile not found for ${by}`);
    }
  }

  let candidates: CandidatePodcast[] = [];
  if (sources.has("candidates")) {
    if (!context.podcast_id) {
      throw new Error("[hydrateVariables] candidates var declared but context has no podcast_id");
    }
    ({ data: candidates } = await callService(listCandidatePodcasts, { podcastId: context.podcast_id, categories: podcast?.categories ?? [] }));
  }

  let episodes: EpisodeRow[] = [];
  if (sources.has("episodes")) {
    if (!context.podcast_id) {
      throw new Error("[hydrateVariables] episodes var declared but context has no podcast_id");
    }
    ({ data: episodes } = await callService(listSeedEpisodes, { podcastId: context.podcast_id, limit: LATEST_EPISODES_LIMIT }));
  }

  const input: ResolverInput = { promptKey, podcast, profile, candidates, episodes, context };
  const variables: Record<string, string> = {};
  for (const key of declared) {
    variables[key] = VARIABLE_RESOLVERS[key].resolve(input);
  }

  const missing = declared.filter((k) => !variables[k] && !VARIABLE_RESOLVERS[k].allowEmpty);
  if (missing.length > 0) {
    throw new Error(`[hydrateVariables] no value for declared vars: ${missing.join(", ")} (promptKey=${promptKey})`);
  }
  return variables;
}
