import { defineSection } from '@/components/admin/manage/types';
import {
  PodcastSimilarPodsReview,
  type PodcastSimilarPodsItem,
} from '@/components/admin/ui/shared/PodcastSimilarPodsReview';
import type { SimilarPodRow } from '@/components/admin/ui/shared/SimilarPodsReview';
import { PodcastSimilarPodsReviewSchema } from '@/schemas/seeding';
import { podcastSeedVars, fetchPodcastRow } from './_seedShared';

// New-pipeline podcast section: similar podcasts, stored in
// page_config.similar_pods and written via a shallow merge (whole array).
// Single-item: items[0] = { similar_pods: SimilarPodRow[] }.
export const similarPodcasts = defineSection<PodcastSimilarPodsItem>({
  id: 'similar_podcasts',
  label: 'Similar Podcasts',
  surface: 'podcast',
  ai: {
    promptKey: 'podcast.similar_podcasts',
    variables: podcastSeedVars,
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const p = await fetchPodcastRow(ctx, accessToken);
      const pageConfig = (p.page_config ?? {}) as { similar_pods?: unknown };
      const list = Array.isArray(pageConfig.similar_pods) ? pageConfig.similar_pods : [];
      const rows: SimilarPodRow[] = list.map((it) => {
        const o = it as { slug?: unknown; name?: unknown; description?: unknown; image_url?: unknown; host?: unknown };
        return {
          slug: typeof o.slug === 'string' ? o.slug : '',
          name: typeof o.name === 'string' ? o.name : '',
          reason: typeof o.description === 'string' ? o.description : '',
          // Round-trip page-rendered fields the review doesn't edit, so a save
          // doesn't blank them.
          ...(typeof o.image_url === 'string' ? { image_url: o.image_url } : {}),
          ...(typeof o.host === 'string' ? { host: o.host } : {}),
        };
      });
      return [{ similar_pods: rows }];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: PodcastSimilarPodsReview,
    rowSchema: PodcastSimilarPodsReviewSchema,
    singleItem: true,
    addActions: [
      {
        label: 'Add similar podcast',
        apply: (items) => {
          const cur = (items[0] as PodcastSimilarPodsItem | undefined) ?? { similar_pods: [] };
          return [{ ...cur, similar_pods: [...(cur.similar_pods ?? []), { slug: '', name: '', reason: '' }] }];
        },
      },
    ],
  },
});
