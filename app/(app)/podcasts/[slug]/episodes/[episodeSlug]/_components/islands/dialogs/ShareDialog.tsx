"use client";

import { ContextShareDialog } from "@/app/_shared/share/ContextShareDialog";
import type { DialogProps } from "./types";

/**
 * The nav's "Share episode": the link share sheet (`ContextShareDialog`, the
 * `V3ShareModal` copy) bound to the episode context, on the episode's
 * CANONICAL URL. Its platform buttons go through `useShare`.
 */
export default function ShareDialog({ ctx, onClose }: DialogProps) {
  // The campaign guest streams in after the page (`ShareGuestName` in page.tsx).
  const guestName = document.querySelector<HTMLElement>("[data-share-guest]")?.dataset.shareGuest;
  const context = guestName && ctx.share.context.type === "episode" ? { ...ctx.share.context, guestName } : ctx.share.context;
  return (
    <ContextShareDialog
      context={context}
      pageUrl={ctx.share.canonicalUrl}
      podcastSlug={ctx.share.podcastSlug}
      previewImageUrl={ctx.share.previewImageUrl}
      onClose={onClose}
    />
  );
}
