"use client";

import { useDelegatedClicks } from "@/app/_shared/islands/useDelegatedClicks";

/**
 * The post's one delegated click listener: its share buttons are server markup
 * with `data-share` (`primitives/delegated.ts` `share()`), which the shared
 * host runs through `runShare` — the same intent / copy and the same
 * `share_v1:content_share` event the Pages route's `useShare` fires. No
 * actions, no dialogs.
 */
export function ActionHost() {
  useDelegatedClicks({
    runAction: async () => ({ success: false, error: "no_actions" }),
    hasDialog: () => false,
  });
  return null;
}
