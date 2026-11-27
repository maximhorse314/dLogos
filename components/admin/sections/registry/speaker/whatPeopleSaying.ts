import { addOne, defineSection } from "@/components/admin/manage/types";
import { MediaLinksReview, type MediaLinkRow } from "@/components/admin/ui/shared/MediaLinksReview";
import { hubEmbeddedMediaAction } from "@/app/_shared/admin/mediaActions";
import { EmbeddedMediaItemSchema } from "@/schemas/seeding";
import { speakerSeedVars } from "./_seedShared";

// New-pipeline speaker section: inserts/updates podcast_embedded_media rows
// with podcast_id NULL, show_on_speaker true (reuses the embedded-media model
// the nomination surface already seeds — see docs/features/seeding/architecture.md).
// Saves via SEED_SECTIONS.speaker_embedded_media.buildWriteOps (keyed by
// section id).
export const whatPeopleSaying = defineSection<MediaLinkRow>({
  id: "speaker_embedded_media",
  label: "What People Are Saying",
  surface: "speaker",
  ai: {
    promptKey: "speaker.embedded_media",
    variables: speakerSeedVars,
  },
  // The hub's embedded media read (`hubEmbeddedMediaAction`): the speaker's list by profile id,
  // both kinds and every status, so the review rewrites what is really stored.
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      if (!ctx.profile_id) return [];
      const res = await hubEmbeddedMediaAction(accessToken, {
        surface: "speaker",
        podcastId: null,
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
      () => ({ url: "", description: "", asset_type: "media" as const, show_on_nomination: false, show_on_podcast: false, show_on_speaker: true }),
      "Add post",
    ),
  },
});
