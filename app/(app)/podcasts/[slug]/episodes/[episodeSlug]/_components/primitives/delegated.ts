import { action as sharedAction, dialog as sharedDialog } from "@/app/_shared/primitives/delegated";
import { EPISODE_SAVE_SIGN_IN } from "@/app/_shared/lib/episodeSave";

/**
 * This route's `data-*` builders: the shared ones with `action` / `dialog`
 * narrowed to the names this page's `ActionHost` handles, so a typo is a type
 * error rather than a dead button. Plus the episode surfaces' own kind, `seek`.
 */

export { share, type ShareSpec } from "@/app/_shared/primitives/delegated";
export { seek } from "@/app/_shared/sections/episode/primitives";

/** Server Actions run from a click (`ActionHost`: `setEpisodeSave`, `setCommentLike`). */
export type EpisodeActionName = "episode-save" | "comment-like";

/**
 * Lazily loaded dialogs. `share` is the page's share sheet (`V3ShareModal` on
 * the episode context); `report-comment` the discussion's report form; `auth`
 * the sign-in dialog, opened directly where a signed-out control needs it.
 */
export type EpisodeDialogName = "share" | "report-comment" | "auth";

export function action(name: EpisodeActionName, payload: Record<string, string | null | undefined> = {}) {
  return sharedAction(name, payload);
}

export function dialog(name: EpisodeDialogName, payload: Record<string, string | null | undefined> = {}) {
  return sharedDialog(name, payload);
}

/** Sign-in first, in the words the Pages route's dialogs use for that control. */
export const SIGN_IN = {
  ...EPISODE_SAVE_SIGN_IN,
  discussion: { title: "Sign in to join the discussion", description: "Create an account or sign in to post comments." },
  rate: { title: "Sign in to rate this episode", description: "Create an account or sign in to leave a rating." },
  ask: { title: "Sign in to ask the episode", description: "Create an account or sign in to ask AI about this conversation." },
} as const;
