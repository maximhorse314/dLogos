"use client";

import { RallyShareDialog } from "@/app/_shared/share/RallyShareDialog";
import type { DialogProps } from "./types";

/**
 * The profile share sheet — the rally share sheet as both Pages views open
 * `UniversalShare`: the speaker card from the speaker view's nav, the fan card
 * from the fan hero's Share. The link is the CANONICAL profile URL.
 */
export default function ShareDialog({ data, ctx, onClose }: DialogProps) {
  const card = {
    name: ctx.share.name,
    xHandle: ctx.share.xHandle,
    slug: ctx.share.slug,
    imageUrl: ctx.share.imageUrl,
    profileUrl: ctx.share.canonicalUrl,
  };
  return data.kind === "fan" ? <RallyShareDialog onClose={onClose} shareFan={card} /> : <RallyShareDialog onClose={onClose} shareSpeaker={card} />;
}
