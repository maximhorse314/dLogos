"use client";

import { ClaimDialog as SharedClaimDialog } from "@/app/_shared/islands/dialogs/ClaimDialog";
import type { DialogProps } from "./types";

/** "Claim this podcast": the one App Router claim dialog, mounted as `podcast_page` (`V3ClaimBanner`'s). */
export default function ClaimDialog({ ctx, onClose }: DialogProps) {
  return <SharedClaimDialog podcast={ctx.podcast} mountedOn="podcast_page" onClose={onClose} />;
}
