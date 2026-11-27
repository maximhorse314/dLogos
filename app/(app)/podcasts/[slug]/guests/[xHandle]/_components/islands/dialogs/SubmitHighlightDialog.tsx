"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { useRouter } from "next/navigation";
import { SubmitHighlightDialog as SharedSubmitHighlightDialog } from "@/app/_shared/islands/dialogs/SubmitHighlightDialog";
import type { DialogProps } from "../ActionHost";

/**
 * "Submit Highlight" — the shared dialog with the nomination section's placement
 * (`NominationEmbeddedMediaSection`'s `SubmitHighlightModal`: the guest's profile,
 * shown on the podcast, speaker and nomination pages). The host asks a signed-out
 * visitor to sign in first; a submission refreshes the page, as the original
 * refreshes its media.
 */
export default function SubmitHighlightDialog({ ctx, onClose }: DialogProps) {
  const router = useRouter();
  return (
    <SharedSubmitHighlightDialog
      onClose={onClose}
      podcastId={ctx.podcast.id}
      podcastName={ctx.podcast.name ?? ""}
      speakerSlug={ctx.speaker.slug ?? null}
      showOnPodcast
      showOnSpeaker
      showOnNomination
      onSuccess={() => refreshPage(router)}
    />
  );
}
