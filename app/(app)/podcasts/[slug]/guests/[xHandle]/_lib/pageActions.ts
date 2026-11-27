import { failedAction as failed, favoriteResult, type PageActionResult } from "@/app/_shared/lib/actionResult";
import { toggleTopicVote } from "@/app/_shared/lib/topicActions";
import { setNominationFavorite } from "@/app/_shared/favorites/actions";
import { asPageResult } from "../../../_lib/pageActions";
import { rallyCatalyst } from "./actions";

/**
 * THE NOMINATION PAGE'S `data-action` CLICKS, routed in the browser to their Server Actions (each
 * `guard` → `callService`, captured on the server): a topic upvote, the section nav's star, a rally
 * behind a Key Catalyst. Each answer becomes what the click host reads (`PageActionResult`).
 */

export type PageActionName = "topic-upvote" | "favorite" | "catalyst-rally";

export async function runNominationAction(name: PageActionName, data: Record<string, string>): Promise<PageActionResult> {
  switch (name) {
    case "topic-upvote":
      return toggleTopicVote(data.topicId, data.voted === "true", "nomination_page");
    case "favorite": {
      // The section nav's star (`setNominationFavorite`).
      if (!data.podcastId || !data.identifier) return failed("Couldn't update your favorites.", "missing_target");
      return favoriteResult(asPageResult(await setNominationFavorite({ podcastId: data.podcastId, identifier: data.identifier, nomineeProfileId: data.nomineeProfileId || undefined, favorite: data.favorited !== "true", source: "nomination_section_nav" })));
    }
    case "catalyst-rally": {
      const reply = await rallyCatalyst({ podcastId: data.podcastId, catalystId: data.catalystId, browserId: data.browserId });
      return reply.success ? { success: true } : asPageResult(reply);
    }
    default:
      return failed("That action isn't available.", "unknown_action");
  }
}
