import { defineSection } from "@/components/admin/manage/types";
import { makeTaxonomyReview, type TaxonomyItem } from "@/components/admin/ui/shared/TaxonomyReview";
import { hubNominationMetadataAction } from "@/app/_shared/admin/hubActions";
import { TAXONOMY_SCHEMAS } from "@/schemas/seeding";
import { filterToValidTags, TAXONOMY_CAPS } from "@/constants/taxonomy";
import { hubData, nominationVars, nomineeRef } from "./_shared";

const { TaxonomyReview, TaxonomyPanels } = makeTaxonomyReview("nomination");

// TAGS ONLY. A nomination has no stored categories — they are derived on read from
// podcast ∩ guest (resolveNominationCategories), so there is nothing here to edit and
// the 'nomination' taxonomy surface has maxCategories: 0. The shared review factory
// handles that: no category row in the body and no "Add category" panel, only
// "Add tags". Edit a nomination's categories by editing the podcast's or the guest's.
export const tagsSection = defineSection<TaxonomyItem>({
  id: "nomination_tags",
  label: "Tags",
  surface: "nomination",
  ai: {
    promptKey: "nomination.tags",
    variables: nominationVars,
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const md = hubData(await hubNominationMetadataAction(accessToken, nomineeRef(ctx)), "Couldn’t load the tags.");
      const tags = filterToValidTags(
        Array.isArray(md.tags) ? (md.tags as unknown[]) : [],
        TAXONOMY_CAPS.nomination.maxTags,
      );
      // Always the single row — a two-list editor with an empty array would leave an
      // admin nothing to add to (same reasoning as the speaker section).
      return [{ categories: [], tags }];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: TaxonomyReview,
    rowSchema: TAXONOMY_SCHEMAS.nomination,
    singleItem: true,
    panels: TaxonomyPanels,
  },
});
