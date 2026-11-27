import { addOne, defineSection } from "@/components/admin/manage/types";
import { UpdatesReview, type UpdateRow } from "@/components/admin/ui/shared/UpdatesReview";
import { hubNominationUpdatesAction } from "@/app/_shared/admin/hubActions";
import { UpdateItemSchema } from "@/schemas/seeding";
import { hubData, nominationVars, nomineeRef } from "./_shared";

export const updates = defineSection<UpdateRow>({
  id: "updates",
  label: "Updates",
  surface: "nomination",
  ai: {
    promptKey: "nomination.updates",
    variables: nominationVars,
  },
  // Reuses the public per-nomination updates endpoint that
  // NominationUpdatesSection / loadGuestPageData already use.
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const { updates } = hubData(await hubNominationUpdatesAction(accessToken, nomineeRef(ctx)), "Couldn’t load the updates.");
      return updates.map((u) => ({ id: u.id, title: u.title, content: u.content }));
    },
  },
  save: {
    attributable: true,
  },
  review: {
    Component: UpdatesReview,
    rowSchema: UpdateItemSchema,
    props: { title: "Updates", addRowLabel: "Add update" },
    addActions: addOne(() => ({ title: "", content: "" }), "Add update"),
  },
});
