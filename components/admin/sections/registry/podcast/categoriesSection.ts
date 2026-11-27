import { defineSection } from '@/components/admin/manage/types';
import { makeTaxonomyReview, type TaxonomyItem } from '@/components/admin/ui/shared/TaxonomyReview';
import { TAXONOMY_SCHEMAS } from '@/schemas/seeding';
import { normalizeToCategorySlugs } from '@/constants/categories';
import { filterToValidTags, TAXONOMY_CAPS } from '@/constants/taxonomy';
import { podcastSeedVars, fetchPodcastRow } from './_seedShared';

const { TaxonomyReview, TaxonomyPanels } = makeTaxonomyReview('podcast');

// New-pipeline podcast section: single-row UPDATE of podcasts.categories (TEXT[] of
// canonical slugs) AND podcasts.tags (TEXT[] of freeform display names). One prompt
// produces both, one UPDATE writes both, so they are one section — splitting them would
// mean two prompts competing to describe the same show. Saves via
// SEED_SECTIONS.categories.buildWriteOps.
//
// The section id stays 'categories' on purpose: it is the key for the admin tracker's
// RPC flag, checkMissingPodcastSections, and the prompt row, so renaming it to
// 'taxonomy' would ripple into a migration for no user-visible gain. The LABEL carries
// the accurate name instead.
export const categories = defineSection<TaxonomyItem>({
  id: 'categories',
  label: 'Categories & Tags',
  surface: 'podcast',
  ai: {
    promptKey: 'podcast.categories',
    variables: podcastSeedVars,
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const p = await fetchPodcastRow(ctx, accessToken);
      const slugs = normalizeToCategorySlugs(Array.isArray(p.categories) ? p.categories : []);
      // Sanitize stored tags on load too: rows written before the cap tightened would
      // otherwise show more chips than a save will accept.
      const tags = filterToValidTags(
        Array.isArray((p as { tags?: unknown }).tags) ? ((p as { tags?: unknown[] }).tags as unknown[]) : [],
        TAXONOMY_CAPS.podcast.maxTags,
      );
      return [{ categories: slugs, tags }];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: TaxonomyReview,
    rowSchema: TAXONOMY_SCHEMAS.podcast,
    singleItem: true,
    panels: TaxonomyPanels,
  },
});
