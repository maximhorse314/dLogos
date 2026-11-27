import { defineSection } from '@/components/admin/manage/types';
import {
  PodcastDescriptionReview,
  type PodcastDescriptionItem,
} from '@/components/admin/ui/shared/PodcastDescriptionReview';
import { PodcastDescriptionSchema } from '@/schemas/seeding';
import { podcastSeedVars, fetchPodcastRow } from './_seedShared';

// New-pipeline podcast section: single-row UPDATE of podcasts.description.
// Saves via SEED_SECTIONS.description.buildWriteOps (keyed by section id).
export const description = defineSection<PodcastDescriptionItem>({
  id: 'description',
  label: 'Description',
  surface: 'podcast',
  ai: {
    promptKey: 'podcast.description',
    variables: podcastSeedVars,
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const p = await fetchPodcastRow(ctx, accessToken);
      const description = typeof p.description === 'string' ? p.description : '';
      return description.trim() ? [{ description }] : [];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: PodcastDescriptionReview,
    rowSchema: PodcastDescriptionSchema,
    singleItem: true,
  },
});
