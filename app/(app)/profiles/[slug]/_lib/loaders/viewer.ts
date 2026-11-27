import { cache } from "react";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { callService } from "@/lib/services/callService";
import { listShapedPodcasts } from "@/services/topics";
import { formatTwitterHandle } from "@/utils/utils";
import { timedQuery } from "../timing";

/**
 * Of the podcasts the viewer voted on, the ones where they have also shaped the conversation —
 * created a topic for this speaker there, or upvoted one (`services/topics` `listShapedPodcasts`).
 * It picks a voted row's next step — "Shape" until they have, then "Rally". `podcastIds` is
 * comma-joined so `cache()` can dedupe it. Topics are keyed by the speaker's handle, so an X-less
 * speaker has none; `topics.speaker_profile_id` exists — switching is a v2 item (page-rpc-redesign.md §9).
 */
export const loadViewerTopicEngagement = cache(
  async (viewerProfileId: string | null, xHandle: string | null, podcastIds: string, slug: string): Promise<string[]> => {
    const ids = podcastIds.split(",").filter(Boolean);
    const handle = formatTwitterHandle(xHandle ?? undefined);
    if (!viewerProfileId || !handle || ids.length === 0) return [];
    try {
      const input = { profileId: viewerProfileId, speakerXHandle: handle, podcastIds: ids };
      return (await timedQuery("viewer:topicEngagement", callService(listShapedPodcasts, input), { slug })).data;
    } catch (error) {
      rethrowNextErrors(error);
      console.error("[profile] viewer topic engagement failed", { slug, error });
      return [];
    }
  },
);
