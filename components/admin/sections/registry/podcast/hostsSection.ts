import { addOne, defineSection } from '@/components/admin/manage/types';
import {
  PodcastHostsReview,
  newHostCard,
  type PodcastHostRow,
} from '@/components/admin/ui/shared/PodcastHostsReview';
import { PodcastHostReviewRowSchema } from '@/schemas/podcastHosts';
import { toPodcastHosts } from '@/lib/podcast/hosts';
import { fetchPodcastRow } from './_seedShared';

// The show's hosts: podcast_hosts rows linking the podcast to dLogos profiles, in
// display order (the first is the primary host). Manage-only — no `ai` slot, so the
// seed flow skips it (AI host seeding is off for now; the Socials section still
// seeds). Saves via SEED_SECTIONS.podcast_hosts.buildWriteOps; `position` is stamped
// from the row order by the Manage flow (orderField). podcasts.host follows the
// saved rows through a DB trigger.
export const podcastHosts = defineSection<PodcastHostRow>({
  id: 'podcast_hosts',
  label: 'Podcast Hosts',
  surface: 'podcast',
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const p = await fetchPodcastRow(ctx, accessToken);
      return toPodcastHosts(p.hosts).map((h) => ({
        id: h.id,
        profile_id: h.profile_id,
        name: h.name,
        slug: h.slug,
        x_handle: h.x_handle,
        image_url: h.image_url,
      }));
    },
  },
  save: {
    orderField: 'position',
    attributable: false,
  },
  review: {
    Component: PodcastHostsReview,
    rowSchema: PodcastHostReviewRowSchema,
    // A new card opens on a speaker search (or "Add manually").
    addActions: addOne(newHostCard, 'Add host'),
  },
});
