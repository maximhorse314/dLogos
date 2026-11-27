import { action as sharedAction, dialog as sharedDialog } from "@/app/_shared/primitives/delegated";

/**
 * This route's `data-*` builders: the shared ones with `action` / `dialog`
 * narrowed to the names this page's `ActionHost` handles, so a typo is a type
 * error rather than a dead button.
 */

export { share, swap, swapCurrent, type ShareSpec } from "@/app/_shared/primitives/delegated";

/** Server Actions (`_lib/actions.ts`). */
export type ProfileActionName = "speaker-favorite" | "nomination-favorite-remove" | "episode-save";

/**
 * Lazily loaded dialogs. `share` is the profile share sheet (`UniversalShare`,
 * speaker or fan, by `kind`); `shape` a board row's post-vote step
 * (`AtomicTopics` for the pair); `add-podcast` / `add-speaker` the owner's
 * "Add" on a favourites quadrant.
 */
export type ProfileDialogName = "share" | "shape" | "add-podcast" | "add-speaker";

export function action(name: ProfileActionName, payload: Record<string, string | null | undefined> = {}) {
  return sharedAction(name, payload);
}

export function dialog(name: ProfileDialogName, payload: Record<string, string | null | undefined> = {}) {
  return sharedDialog(name, payload);
}
