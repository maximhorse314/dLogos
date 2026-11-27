import type { Envelope } from "@/types/api";
import { failedAction as failed, favoriteResult, type PageActionResult } from "@/app/_shared/lib/actionResult";
import { toggleTopicVote } from "@/app/_shared/lib/topicActions";
import { setEpisodeSave } from "@/app/_shared/episodes/actions";
import { EPISODE_SAVE_SIGN_IN } from "@/app/_shared/lib/episodeSave";
import { setPodcastFavorite } from "@/app/_shared/favorites/actions";
import type { PodcastActionName } from "../_components/primitives/delegated";

/**
 * THE PODCAST PAGE'S `data-action` CLICKS, routed in the browser to the shared Server Actions
 * (each `guard` → `callService`, captured on the server): the favourite star, a topic upvote, an
 * episode save. Each answer becomes what the click host reads (`PageActionResult`): a sign-in
 * dialog where the original asks for one, else the action's own message.
 */

/** An action's envelope as the click host reads it; a `sign_in` refusal opens `signIn` when given. */
export function asPageResult(reply: Envelope<unknown>, signIn?: PageActionResult["authPrompt"]): PageActionResult {
  if (reply.success) return { success: true, message: reply.message };
  if (reply.error === "sign_in" && signIn) return { success: false, message: reply.message, error: "unauthenticated", authPrompt: signIn };
  return { success: false, message: reply.message, error: reply.error };
}

export async function runPodcastAction(name: PodcastActionName, data: Record<string, string>): Promise<PageActionResult> {
  switch (name) {
    case "podcast-favorite":
      return favoriteResult(await togglePodcastFavorite(data.podcastId, data.podcastName, data.favorited === "true"));
    case "topic-upvote": {
      const voted = data.voted === "true";
      const result = await toggleTopicVote(data.topicId, voted, "podcast_page");
      // The original opens the share sheet for the item just upvoted.
      if (result.success && !voted && data.shareContext) {
        result.openDialog = { name: "share", data: { context: data.shareContext } };
      }
      return result;
    }
    case "episode-save": {
      // An episode card's heart (a favourite), or the featured episode's favourite / listen later.
      const kind = data.kind ?? "favorite";
      const result = await toggleEpisodeSave(data.episodeId, kind, data.saved === "true", data.surface ?? "episode_card");
      return kind === "favorite" ? favoriteResult(result) : result;
    }
    default:
      return failed("That action isn't available.", "unknown_action");
  }
}

/** The section nav's star (`setPodcastFavorite`). Signed out, the original asks the fan to sign in, then favourites. */
async function togglePodcastFavorite(podcastId: string | undefined, podcastName: string | undefined, isFavorited: boolean): Promise<PageActionResult> {
  if (!podcastId) return failed("Couldn't update your favorites.", "missing_podcast");
  const reply = await setPodcastFavorite({ podcastId, favorite: !isFavorited, podcastName: podcastName || undefined, source: "podcast_section_nav" });
  return asPageResult(reply, {
    title: "Sign in to favorite",
    description: `Join the community to suggest and vote for guests you want to see on ${podcastName || "this podcast"}.`,
    retry: true,
  });
}

/** An episode save (`setEpisodeSave`): the filled control is the feedback on success (no toast), as before. */
async function toggleEpisodeSave(episodeId: string | undefined, kind: string, saved: boolean, surface: string): Promise<PageActionResult> {
  const reply = await setEpisodeSave({ episodeId, kind, saved, surface });
  if (reply.success) return { success: true };
  return asPageResult(reply, kind === "favorite" && surface !== "episode_card" ? EPISODE_SAVE_SIGN_IN.favorite : EPISODE_SAVE_SIGN_IN.save);
}
