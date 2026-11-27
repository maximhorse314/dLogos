import { defineSection } from '@/components/admin/manage/types';
import {
  PodcastSocialsReview,
  type PodcastSocialsItem,
  type PodcastSocialLink,
} from '@/components/admin/ui/shared/PodcastSocialsReview';
import { PodcastSocialsReviewSchema } from '@/schemas/seeding';
import { podcastSeedVars, fetchPodcastRow } from './_seedShared';

// The podcast's social links (→ podcasts.social_links). Single-item.
//
// The id and prompt key keep their historical `host_and_socials` name: it keys the
// prompt row, the campaign auto-seed and its missing-section check. Hosts left this
// section for `podcast_hosts` (hostsSection.ts); AI seeding covers socials only, so a
// generation's `hosts` are dropped by the adapter and ignored on save.
export const podcastSocials = defineSection<PodcastSocialsItem>({
  id: 'host_and_socials',
  label: 'Podcast Socials',
  surface: 'podcast',
  ai: {
    promptKey: 'podcast.host_and_socials',
    variables: podcastSeedVars,
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const p = await fetchPodcastRow(ctx, accessToken);
      // Stamp loaded rows with a stable synthetic `id` so the shared RowListEditor
      // treats them as ESTABLISHED (solid card); rows the admin adds carry no id →
      // they land in the dashed "New (unsaved)" card. The id is review-only — the
      // save path (cleanSocialLinks) ignores it.
      const social_links: PodcastSocialLink[] = Array.isArray(p.social_links)
        ? (p.social_links as unknown[])
            .map((s) => s as Partial<PodcastSocialLink>)
            .map((s, i) => ({
              id: `social-${i}`,
              name: typeof s.name === 'string' ? s.name : '',
              url: typeof s.url === 'string' ? s.url : '',
              // Round-trip the custom-icon fields so a save never drops them.
              ...(typeof s.platform === 'string' ? { platform: s.platform } : {}),
              ...(typeof s.custom_icon_url === 'string' ? { custom_icon_url: s.custom_icon_url } : {}),
            }))
        : [];
      return social_links.length === 0 ? [] : [{ social_links }];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: PodcastSocialsReview,
    rowSchema: PodcastSocialsReviewSchema,
    singleItem: true,
    // Single-item nested-add: append a blank social link to items[0].
    addActions: [
      {
        label: 'Add social link',
        apply: (items) => {
          const cur = (items[0] as PodcastSocialsItem | undefined) ?? { social_links: [] };
          return [{ social_links: [...(cur.social_links ?? []), { name: '', url: '' }] }];
        },
      },
    ],
  },
});
