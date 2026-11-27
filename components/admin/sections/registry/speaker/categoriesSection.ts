import { defineSection } from '@/components/admin/manage/types';
import { makeTaxonomyReview, type TaxonomyItem } from '@/components/admin/ui/shared/TaxonomyReview';
import { TAXONOMY_SCHEMAS } from '@/schemas/seeding';
import { normalizeToCategorySlugs } from '@/constants/categories';
import { filterToValidTags, TAXONOMY_CAPS } from '@/constants/taxonomy';
import { speakerSeedVars, fetchProfileRow } from './_seedShared';

const { TaxonomyReview, TaxonomyPanels } = makeTaxonomyReview('speaker');

// New-pipeline speaker section: single-row UPDATE of profiles.categories (canonical
// slugs) and profiles.tags (freeform display names). Saves via
// SEED_SECTIONS.speaker_categories.buildWriteOps, matching bio/socials.
//
// Same caps as the podcast surface (5 categories / 3 tags): a speaker's range is as
// broad as a show's, unlike a single nomination or topic.
export const categoriesSection = defineSection<TaxonomyItem>({
  id: 'speaker_categories',
  label: 'Categories & Tags',
  surface: 'speaker',
  ai: {
    promptKey: 'speaker.categories',
    variables: speakerSeedVars,
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const p = await fetchProfileRow(ctx, accessToken);
      const categories = normalizeToCategorySlugs(Array.isArray(p.categories) ? p.categories : []);
      const tags = filterToValidTags(
        Array.isArray(p.tags) ? (p.tags as unknown[]) : [],
        TAXONOMY_CAPS.speaker.maxTags,
      );
      // Unlike bio (which returns [] when blank so the card reads as empty), always
      // return the single row: this is a two-list editor, and an empty array would give
      // an admin no chips to add to.
      return [{ categories, tags }];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: TaxonomyReview,
    rowSchema: TAXONOMY_SCHEMAS.speaker,
    singleItem: true,
    panels: TaxonomyPanels,
  },
});
