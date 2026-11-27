import { addOne, defineSection } from "@/components/admin/manage/types";
import { PeopleReview, type PersonRow } from "@/components/admin/ui/shared/PeopleReview";
import { hubKeyCatalystsAction } from "@/app/_shared/admin/catalystActions";
import { CatalystItemSchema } from "@/schemas/seeding";
import { nominationVars } from "./_shared";

export const catalysts = defineSection<PersonRow>({
  id: "catalysts",
  label: "Key Catalysts",
  surface: "nomination",
  ai: {
    promptKey: "nomination.catalysts",
    variables: nominationVars,
  },
  // The nomination's catalyst list (`hubKeyCatalystsAction` over `services/catalysts` listCatalysts),
  // by the nominee's profile id.
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      if (!ctx.profile_id) throw new Error("This nominee has no profile to load by");
      const res = await hubKeyCatalystsAction(accessToken, { podcastId: ctx.podcast_id, profileId: ctx.profile_id });
      if (!res.success) throw new Error(res.message || "Couldn't load the catalysts.");
      return res.data.catalysts.map((c) => ({
        id: c.id,
        name: c.name,
        comment: c.comment ?? "",
        descriptor: c.descriptor ?? "",
        social_url: c.social_url ?? "",
        image_url: c.image_url ?? "",
      }));
    },
  },
  save: {
    orderField: "display_order",
    attributable: false,
  },
  review: {
    Component: PeopleReview,
    rowSchema: CatalystItemSchema,
    props: { title: "Key Catalysts", addRowLabel: "Add catalyst" },
    addActions: addOne(
      () => ({ name: "", comment: "", descriptor: "", social_url: "", image_url: "" }),
      "Add catalyst",
    ),
  },
});
