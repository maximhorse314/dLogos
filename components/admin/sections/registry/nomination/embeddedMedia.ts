import { addOne, defineSection } from "@/components/admin/manage/types";
import { MediaLinksReview, type MediaLinkRow } from "@/components/admin/ui/shared/MediaLinksReview";
import { hubEmbeddedMediaAction } from "@/app/_shared/admin/mediaActions";
import { EmbeddedMediaItemSchema } from "@/schemas/seeding";
import { nominationVars } from "./_shared";

export const embeddedMedia = defineSection<MediaLinkRow>({
  id: "embedded_media",
  label: "What People Are Saying",
  surface: "nomination",
  ai: {
    promptKey: "nomination.embedded_media",
    variables: nominationVars,
  },
  // The hub's embedded media read (`hubEmbeddedMediaAction`): the nomination's list by the
  // nominee's profile id, both kinds (media and link) and every status, so admin-curated rows the
  // page does not show yet are reviewed too. The save target's purge step is scoped to seeder
  // creator_id, so saves only touch admin-curated rows even if user submissions show up here too.
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      if (!ctx.profile_id) throw new Error("This nominee has no profile to load by");
      const res = await hubEmbeddedMediaAction(accessToken, {
        surface: "nomination",
        podcastId: ctx.podcast_id,
        nomineeProfileId: ctx.profile_id,
        assetTypes: ["media", "link"],
        allStatuses: true,
      });
      if (!res.success) throw new Error(res.message || "Couldn't load the media.");
      return res.data.map((r) => ({
        id: r.id,
        url: r.assetUrl,
        description: r.description ?? "",
        asset_type: r.assetType,
        // Placement flags so the "Feature on" toggles reflect + persist DB state.
        show_on_podcast: r.showOnPodcast,
        show_on_speaker: r.showOnSpeaker,
        show_on_nomination: r.showOnNomination,
      }));
    },
  },
  save: {
    orderField: "order",
    attributable: false,
  },
  review: {
    Component: MediaLinksReview,
    rowSchema: EmbeddedMediaItemSchema,
    props: { title: "What People Are Saying", addRowLabel: "Add post" },
    addActions: addOne(
      () => ({ url: "", description: "", asset_type: "media" as const, show_on_nomination: true, show_on_podcast: false, show_on_speaker: false }),
      "Add post",
    ),
  },
});
