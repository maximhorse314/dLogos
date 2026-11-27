"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { useRouter } from "next/navigation";
import { SubmitHighlightDialog as SharedSubmitHighlightDialog } from "@/app/_shared/islands/dialogs/SubmitHighlightDialog";
import type { DialogProps } from "./types";

/**
 * "Submit Highlight" — the shared dialog with the podcast page's defaults
 * (`show_on_podcast`); the host asks a signed-out visitor to sign in first. A
 * submission refreshes the page, as the original refreshes its media.
 */
export default function SubmitHighlightDialog({ ctx, onClose }: DialogProps) {
  const router = useRouter();
  return (
    <SharedSubmitHighlightDialog onClose={onClose} podcastId={ctx.podcast.id} podcastName={ctx.podcast.name} onSuccess={() => refreshPage(router)} />
  );
}
