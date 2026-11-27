"use client";

import { generateDisplayName } from "@/utils/utils";
import { SuggestTopicDialog as SharedSuggestTopicDialog } from "@/app/_shared/islands/dialogs/SuggestTopicDialog";
import type { DialogProps } from "../ActionHost";

/** The shared suggest dialog, targeted at this page's pair. */
export default function SuggestTopicDialog({ ctx, onClose }: DialogProps) {
  return (
    <SharedSuggestTopicDialog
      target={{ podcastId: ctx.podcast.id, speakerProfileId: ctx.speaker.id ?? null, speakerXHandle: ctx.speaker.x_handle ?? null }}
      guestName={generateDisplayName(ctx.speaker)}
      onClose={onClose}
    />
  );
}
