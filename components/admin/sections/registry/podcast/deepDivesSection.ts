import { defineSection } from "@/components/admin/manage/types";
import { MediaLinksReview, type MediaLinkRow } from "@/components/admin/ui/shared/MediaLinksReview";
import { hubEmbeddedMediaAction } from "@/app/_shared/admin/mediaActions";
import { EmbeddedMediaItemSchema } from "@/schemas/seeding";

// New-pipeline podcast section: Deep Dive links — podcast-level
// podcast_embedded_media (asset_type='link', show_on_podcast=true, no nominee).
//
// MANAGE-ONLY: intentionally NOT AI-seedable (no `ai` slot), so it is excluded
// from the seed wizard (Configure/Generate/Review filter on `!!s.ai`). Admins add
// and edit deep-dive links manually in the Manage modal; auto-generation of these
// links (which produced low-value / unreliable results) is disabled.
export const deepDives = defineSection<MediaLinkRow>({
  id: "deep_dives",
  label: "Deep Dive Links",
  surface: "podcast",
  manage: {
    loadRows: async (ctx, { accessToken }) => {
      const res = await hubEmbeddedMediaAction(accessToken, { surface: "podcast", podcastId: ctx.podcast_id, nomineeProfileId: null, assetTypes: ["link"] });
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
    props: { title: "Deep Dive Links", addRowLabel: "Add link" },
    addActions: [
      { label: "Add deep dive", apply: (items) => [...items, { url: "", description: "" }] },
    ],
  },
});
