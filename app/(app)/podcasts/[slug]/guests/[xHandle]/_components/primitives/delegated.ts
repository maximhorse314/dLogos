import {
  action as sharedAction,
  dialog as sharedDialog,
} from "@/app/_shared/primitives/delegated";
import type { PageActionName } from "../../_lib/pageActions";

/**
 * This route's `data-*` builders: the shared ones (`app/_shared/primitives/delegated.ts`)
 * with `action` / `dialog` narrowed to the names this page's `ActionHost` handles,
 * so a typo is a type error rather than a dead button.
 */

export {
  share,
  swap,
  swapCurrent,
  scrollBackTo,
  scrollToTopOf,
  type ShareSpec,
} from "@/app/_shared/primitives/delegated";

/** `submit-highlight` the Voices section's submit form (the shared `SubmitHighlightDialog`,
 *  sign-in first); `champion-hub` the Champion Hub modal (its data rides as `data-hub`). */
export type DialogName = "video" | "suggest-topic" | "activity" | "vote-sheet" | "submit-highlight" | "champion-hub";

export function action(name: PageActionName, payload: Record<string, string | null | undefined> = {}) {
  return sharedAction(name, payload);
}

export function dialog(name: DialogName, payload: Record<string, string | null | undefined> = {}) {
  return sharedDialog(name, payload);
}
