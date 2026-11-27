import { setNominationFavorite, setSpeakerFavorite } from "@/app/_shared/favorites/actions";
import { failedAction as failed, favoriteResult, type PageActionResult } from "@/app/_shared/lib/actionResult";
import { setEpisodeSave } from "@/app/_shared/episodes/actions";
import { episodeSaveResult } from "@/app/_shared/lib/episodeSave";
import type { ProfileActionName } from "../_components/primitives/delegated";

/**
 * THE PROFILE PAGE'S DELEGATED ACTIONS, as the click host (`ActionHost`, in the browser) runs them:
 * each `data-action` name calls its shared Server Action (`guard` + `callService`, captured on the
 * server) and words the envelope as `PageActionResult` (a sign-in dialog instead of a toast where
 * the control asks for one). Identity is the verified identity cookie, read by those actions. The
 * page is refreshed by the click host, so what the fan then sees is the server's answer. Voting
 * and rallying are links into the nominate flow, not actions.
 */
export async function runPageAction(name: ProfileActionName, data: Record<string, string>): Promise<PageActionResult> {
  switch (name) {
    case "speaker-favorite":
      return favoriteResult(await toggleSpeakerFavorite(data.identifier, data.favorited === "true"));
    case "nomination-favorite-remove":
      return favoriteResult(await removeFavoriteNomination(data.podcastId, data.identifier));
    case "episode-save": {
      // The owner's shelf control only takes an episode off favourites / Listen later.
      const kind = data.kind === "watchlist" ? "watchlist" : "favorite";
      const result = episodeSaveResult(await setEpisodeSave({ episodeId: data.episodeId, kind, saved: true, surface: "profile_shelf" }), kind, "profile_shelf");
      return kind === "favorite" ? favoriteResult(result) : result;
    }
    default:
      return failed("That action isn't available.", "unknown_action");
  }
}

/** The hero's star (`setSpeakerFavorite`). Signed out: the sign-in dialog, then the favourite. */
async function toggleSpeakerFavorite(identifier: string | undefined, isFavorited: boolean): Promise<PageActionResult> {
  if (!identifier) return failed("Couldn't update your favorites.", "missing_speaker");
  const action = isFavorited ? "remove" : "add";
  const result = await setSpeakerFavorite({ identifier, favorite: !isFavorited, source: `profile_page:${action}` });
  if (!result.success && result.error === "sign_in") {
    return {
      ...failed("Please log in to favorite speakers.", "unauthenticated"),
      authPrompt: { title: "Log in to vote", description: "Enter your email to receive a verification code", retry: true },
    };
  }
  // The star's own failure copy, whatever the shared action says (as when it called the route).
  if (!result.success) return failed("Couldn't update your favorites — please try again.", result.error || "favorite_failed");
  return { success: true, message: isFavorited ? "Removed from your favorite speakers" : "Added to your favorite speakers" };
}

/** The owner's ✕ on a favourite nomination (`setNominationFavorite`). */
async function removeFavoriteNomination(podcastId: string | undefined, identifier: string | undefined): Promise<PageActionResult> {
  if (!podcastId || !identifier) return failed("Couldn't update your favorites.", "missing_target");
  const result = await setNominationFavorite({ podcastId, identifier, favorite: false, source: "profile_favorites" });
  return result.success ? { success: true, message: result.message } : failed(result.message, result.error);
}
