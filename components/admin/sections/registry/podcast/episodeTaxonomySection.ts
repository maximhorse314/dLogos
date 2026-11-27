import { defineSection } from "@/components/admin/manage/types";
import {
  EpisodeTaxonomyReview,
  type EpisodeTaxonomyItem,
} from "@/components/admin/ui/shared/EpisodeTaxonomyReview";
import { EpisodeTaxonomyItemSchema } from "@/schemas/seeding";
import { normalizeToCategorySlugs } from "@/constants/categories";
import { filterToValidTags, TAXONOMY_CAPS } from "@/constants/taxonomy";
import { listPodcastEpisodesAction } from "@/app/_shared/admin/episodeActions";
import { podcastSeedVars } from "./_seedShared";
import type { ModalContext } from "@/components/admin/manage/types";

/** Must match LATEST_EPISODES_LIMIT in ops-runner's hydrateVariables — the prompt is
 *  shown this many episodes, so the review list shows the same ones. */
const LATEST_EPISODES_LIMIT = 6;

type EpisodeRow = {
  id?: unknown;
  title?: unknown;
  categories?: unknown;
  tags?: unknown;
};

// New-pipeline podcast section: per-episode UPDATE of episodes.categories and
// episodes.tags for the show's most recent episodes. The only MULTI-ROW section on this
// surface — one prompt classifies the batch, and SEED_SECTIONS.episode_taxonomy emits
// one addressable UPDATE per episode.
//
// Its rows are NOT insertable or deletable: episodes are created by ops-runner's
// feed ingest (podcastIndex/feeds) and this section only annotates them, which is why there is no
// addActions and why the write policy allows `update` alone.
export const episodeTaxonomy = defineSection<EpisodeTaxonomyItem>({
  id: "episode_taxonomy",
  label: "Episode Categories & Tags",
  surface: "podcast",
  ai: {
    promptKey: "podcast.episode_taxonomy",
    variables: podcastSeedVars,
  },
  manage: {
    // Read through the same episode list the podcast page uses (`listPodcastEpisodesAction`:
    // table-first, each episode's id + current taxonomy), newest first, matching the batch
    // the prompt is hydrated with.
    loadRows: async (ctx: ModalContext) => {
      const podcastId = typeof ctx.podcast_id === "string" ? ctx.podcast_id : "";
      if (!podcastId) throw new Error("podcast_id is required to load episode taxonomy");
      const result = await listPodcastEpisodesAction({ podcastId, limit: LATEST_EPISODES_LIMIT });
      if (!result.success) throw new Error(result.message);
      const episodes: EpisodeRow[] = result.data.episodes;
      return episodes
        // A live-RSS episode has no DB row and therefore no id to UPDATE — it cannot be
        // annotated until the feed syncs, so it is not offered for editing.
        .filter((e): e is EpisodeRow & { id: string } => typeof e.id === "string" && !!e.id)
        .map((e) => ({
          episode_id: e.id,
          title: typeof e.title === "string" ? e.title : "",
          categories: normalizeToCategorySlugs(Array.isArray(e.categories) ? e.categories : []),
          // Sanitize stored tags on load too, so a row written before the cap tightened
          // does not show more chips than a save will accept.
          tags: filterToValidTags(
            Array.isArray(e.tags) ? e.tags : [],
            TAXONOMY_CAPS.topic.maxTags,
          ),
        }));
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: EpisodeTaxonomyReview,
    // Per-ROW schema (not the whole { episodes: [...] } wrapper): the review layer
    // validates each row independently, which is also why one bad episode cannot
    // invalidate the batch.
    rowSchema: EpisodeTaxonomyItemSchema,
  },
});
