/**
 * The share section's two-column body: the card preview on the left, the
 * labelled platform grid on the right.
 *
 * Extracted so the three inline share sections (nomination, podcast, speaker)
 * share ONE set of layout numbers instead of three copies that drift. The
 * button row itself is not re-implemented here either: `ShareSocialButtons` is
 * the row every surface already uses, and it is bound to the `useShare`
 * chokepoint, so a section cannot share without the `share_v1:*` event firing.
 *
 * The heading above it stays with the caller: the guest page's is inline-
 * editable, the podcast page's comes from its page_config override, and the
 * speaker page's is fixed. One shell over three heading treatments would be a
 * worse seam than three callers over one body.
 */

import React from "react";
import { ShareSocialButtons } from "@/components/engage/ShareSocialButtons";
import type { ShareSurface, ShareTarget } from "@/hooks/useShare";

interface ShareSectionBodyProps {
  /** The card preview column. Omitted, the buttons take the full width. */
  preview?: React.ReactNode;
  /** Canonical URL being shared. */
  shareUrl: string;
  /** The message, with or without the URL; the row hands the bare text on. */
  shareText: string;
  target: ShareTarget;
  surface: ShareSurface;
}

export function ShareSectionBody({ preview, shareUrl, shareText, target, surface }: ShareSectionBodyProps) {
  return (
    <div className="flex flex-col md:flex-row md:items-center gap-6 md:gap-12 pt-2">
      {preview ? <div className="w-full md:max-w-[420px] md:flex-shrink-0">{preview}</div> : null}
      <div className="flex-1 flex justify-center">
        <ShareSocialButtons
          shareUrl={shareUrl}
          shareText={shareText}
          withLabels
          size="lg"
          className="grid grid-cols-3 gap-x-10 sm:gap-x-12 gap-y-7"
          surface={surface}
          target={target}
        />
      </div>
    </div>
  );
}
