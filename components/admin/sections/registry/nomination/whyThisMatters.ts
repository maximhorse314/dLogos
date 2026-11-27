import { defineSection } from "@/components/admin/manage/types";
import { WhyThisMattersReview, type WhyThisMattersItem } from "@/components/admin/ui/shared/WhyThisMattersReview";
import { hubNominationMetadataAction } from "@/app/_shared/admin/hubActions";
import { WhyThisMattersReviewSchema } from "@/schemas/seeding";
import { hubData, nominationVars, nomineeRef } from "./_shared";

export const whyThisMatters = defineSection<WhyThisMattersItem>({
  id: "why_this_matters",
  label: "Why This Matters",
  surface: "nomination",
  ai: {
    promptKey: "nomination.why_this_matters",
    variables: nominationVars,
  },
  // Reuses the existing public nomination metadata endpoint, which already
  // returns why_this_matters + sources for the page to read.
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const md = hubData(await hubNominationMetadataAction(accessToken, nomineeRef(ctx)), "Couldn’t load why this matters.");
      const sources = Array.isArray(md.sources) ? md.sources : [];
      if (!md.why_this_matters && sources.length === 0) return [];
      return [{ why_this_matters: md.why_this_matters ?? "", sources }];
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: WhyThisMattersReview,
    rowSchema: WhyThisMattersReviewSchema,
    props: { title: "Why This Matters" },
    singleItem: true,
    // Nested-add: prepend a fresh source to item[0].sources (new source on top,
    // consistent with the other sections). The modal routes single-item add
    // actions through this same shape.
    addActions: [
      {
        label: "Add source",
        apply: (items) => {
          const cur =
            (items[0] as { why_this_matters?: string; sources?: { title: string; url: string }[] } | undefined) ??
            { sources: [] };
          // Append (bottom): sources read as an ordered citation list, so a new
          // one belongs at the end, not jumping to the top.
          return [
            { ...cur, sources: [...(cur.sources ?? []), { title: "", url: "" }] },
          ];
        },
      },
    ],
  },
});
