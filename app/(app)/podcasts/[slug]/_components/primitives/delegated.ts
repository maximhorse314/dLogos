import { action as sharedAction, dialog as sharedDialog } from "@/app/_shared/primitives/delegated";

/**
 * This route's `data-*` builders: the shared ones with `action` / `dialog`
 * narrowed to the names this page's `ActionHost` handles, so a typo is a type
 * error rather than a dead button.
 */

export { share, swap, swapCurrent, type ShareSpec } from "@/app/_shared/primitives/delegated";

/** The `data-action` clicks (`_lib/pageActions.ts`). */
export type PodcastActionName = "podcast-favorite" | "topic-upvote" | "episode-save";

/**
 * Lazily loaded dialogs. `share` is the page's share island (UniversalShare /
 * V3ShareModal) keyed by a JSON `context`; `activity` the "View all activity"
 * modal; `claim` the one claim modal (`ClaimModal`, mounted as `podcast_page`);
 * `voters` a nominee's full fan list (`VotersDialog`); `submit-highlight` the Community
 * Highlights submit form (the shared `SubmitHighlightDialog`).
 */
export type PodcastDialogName = "share" | "activity" | "claim" | "suggest-topic" | "voters" | "submit-highlight";

export function action(name: PodcastActionName, payload: Record<string, string | null | undefined> = {}) {
  return sharedAction(name, payload);
}

export function dialog(name: PodcastDialogName, payload: Record<string, string | null | undefined> = {}) {
  return sharedDialog(name, payload);
}
