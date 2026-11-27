import { defineSection } from '@/components/admin/manage/types';
import { boostEnabledFor } from "@/lib/nomination/boostEnabled";
import {
  PodcastLayoutReview,
  PodcastLayoutReviewSchema,
  PodcastLayoutResetActions,
  type PodcastLayoutItem,
} from '@/components/admin/ui/shared/PodcastLayoutReview';
import { buildPodcastLayoutRows } from '@/lib/podcast/sections';
import { fetchPodcastRow } from './_seedShared';

// MANAGE-ONLY section (no `ai` slot — not generatable). Edits the page_config
// LAYOUT slice (hide-page, section visibility/order, hero stats + activity speed,
// pledge/boost). Saves via the page_layout SeedSection's shallow-merge op, so
// other page_config keys (similar_pods, additional_hosts, featured episode) are
// untouched. The seed flow excludes it (no `ai`); only the Manage modal shows it.
export const pageLayout = defineSection<PodcastLayoutItem>({
  id: 'page_layout',
  label: 'Page Layout',
  surface: 'podcast',
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const p = await fetchPodcastRow(ctx, accessToken);
      const pc = (p.page_config && typeof p.page_config === 'object' ? p.page_config : {}) as Record<string, unknown>;
      return [
        {
          hidden: pc.hidden === true,
          sections: buildPodcastLayoutRows(pc.sections),
          hero: (pc.hero && typeof pc.hero === 'object' ? pc.hero : {}) as Record<string, unknown>,
          pledge_enabled: pc.pledge_enabled === true,
          // What the show actually stored, so a save leaves an unset switch unset
          // (it follows the global default) unless the admin changes it.
          pledge_enabled_set: typeof pc.pledge_enabled === 'boolean',
          pledge_enabled_loaded: pc.pledge_enabled === true,
          // Read through the ONE runtime rule (absent = on) so the switch cannot
          // read "off" above a page that is taking boosts (t123).
          boost_enabled: boostEnabledFor(pc as { boost_enabled?: boolean }),
        },
      ];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: PodcastLayoutReview,
    rowSchema: PodcastLayoutReviewSchema,
    singleItem: true,
    FooterActions: PodcastLayoutResetActions,
  },
});
