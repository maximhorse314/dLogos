import { defineSection } from "@/components/admin/manage/types";
import { MediaLinksReview, type MediaLinkRow } from "@/components/admin/ui/shared/MediaLinksReview";
import { hubEmbeddedMediaAction } from "@/app/_shared/admin/mediaActions";
import { EmbeddedMediaItemSchema } from "@/schemas/seeding";
import { podcastSeedVars } from "./_seedShared";

// New-pipeline podcast section: Community Highlights — podcast-level
// podcast_embedded_media (asset_type='media', show_on_podcast=true, no nominee).
export const clipsHighlights = defineSection<MediaLinkRow>({
  id: "clips_highlights",
  label: "Community Highlights",
  surface: "podcast",
  ai: {
    promptKey: "podcast.clips_highlights",
    variables: podcastSeedVars,
  },
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const res = await hubEmbeddedMediaAction(accessToken, { surface: "podcast", podcastId: ctx.podcast_id, nomineeProfileId: null, assetTypes: ["media"] });
      if (!res.success) throw new Error(res.message || "Couldn't load the media.");
      return res.data.map((r) => ({ id: r.id, url: r.assetUrl, description: r.description ?? "" }));
    },
  },
  save: {
    attributable: false,
  },
  review: {
    Component: MediaLinksReview,
    rowSchema: EmbeddedMediaItemSchema,
    props: { title: "Community Highlights", addRowLabel: "Add clip" },
    addActions: [
      { label: "Add clip", apply: (items) => [...items, { url: "", description: "" }] },
    ],
  },
});
