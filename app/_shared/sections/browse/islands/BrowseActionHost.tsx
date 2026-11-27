"use client";

import dynamic from "next/dynamic";
import { useDelegatedClicks } from "../../../islands/useDelegatedClicks";
import type { DialogProps } from "./dialogs/types";

/**
 * The browse pages' delegated click handler: the shared `useDelegatedClicks`
 * with the two "suggest" dialogs (`data-dialog="suggest-podcast"` /
 * `"suggest-speaker"`), the cards' share buttons (`data-share`) and the
 * shelves' arrows. No Server Actions — these pages write nothing themselves;
 * votes go through the nominate flow by link.
 */
const DIALOGS: Record<string, React.ComponentType<DialogProps>> = {
  "suggest-podcast": dynamic(() => import("./dialogs/SuggestPodcastDialog"), { ssr: false }),
  "suggest-speaker": dynamic(() => import("./dialogs/SuggestSpeakerDialog"), { ssr: false }),
};

export function BrowseActionHost() {
  const { dialog, closeDialog } = useDelegatedClicks({
    runAction: async () => ({ success: false, error: "no_actions" }),
    hasDialog: (name) => name in DIALOGS,
  });
  const Dialog = dialog ? DIALOGS[dialog.name] : null;
  return <>{Dialog && dialog && <Dialog data={dialog.data} ctx={null} onClose={closeDialog} />}</>;
}
