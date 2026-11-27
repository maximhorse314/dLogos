"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { OPEN_FLOW_EVENT } from "@/app/_shared/lib/flow";
import { VoteForm } from "../VoteForm";
import type { DialogProps } from "../ActionHost";

/**
 * The canonical `mobileSheetMode` sheet (`components/nomination/NominationSignForm.tsx`):
 * a full-screen bottom sheet, "Complete your signature", holding the same form
 * as the desktop rail (`VoteForm`). Only a signed-out fan reaches it — the
 * compact card's Vote (and the sticky bar's) is `dialog("vote-sheet")` for
 * them, a link to the flow's vote for everyone else.
 *
 * VoteForm's Vote mints the shallow identity and dispatches the flow event;
 * the sheet closes on that event (canonical `setIsMobileSheetOpen(false)`
 * before `onVote`).
 *
 * `data`: `xHandle` (handle-first, slug for an X-less nominee) and
 * `speakerName`; the rest of the OAuth pending payload comes from `ctx`.
 */

/** `sheetVariants`' `data-[state=closed]:duration-300`. */
const CLOSE_MS = 300;

export default function VoteSheet({ data, ctx, onClose }: DialogProps) {
  const [open, setOpen] = useState(true);
  const contentRef = useRef<HTMLDivElement>(null);
  const speakerName = data.speakerName || "this guest";
  const { speaker, podcast } = ctx;

  // The host hands a fresh `onClose` every render; the exit timer must not restart.
  const closed = useEffectEvent(() => onClose());
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => closed(), CLOSE_MS);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener(OPEN_FLOW_EVENT, close);
    return () => window.removeEventListener(OPEN_FLOW_EVENT, close);
  }, []);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        ref={contentRef}
        side="bottom"
        className="border-t-0 bg-white dark:bg-[#0e0b16] px-4 pt-3 pb-8 h-[100dvh] max-h-[100dvh] rounded-t-none overflow-y-auto"
        onOpenAutoFocus={(e) => {
          // The Vote tap focused the keyboard warmer so iOS opened the
          // keyboard; hand focus to the real first-name input synchronously.
          e.preventDefault();
          contentRef.current?.querySelector<HTMLInputElement>("input#firstName")?.focus();
        }}
      >
        <div className="flex justify-center pb-3">
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
        </div>
        <SheetHeader className="mb-4 text-left">
          <SheetTitle className="text-xl font-bold text-gray-900 dark:text-white">Complete your signature</SheetTitle>
        </SheetHeader>
        <VoteForm
          isSignedIn={false}
          speakerName={speakerName}
          profile={null}
          pending={{
            podcastId: podcast.id,
            xHandle: data.xHandle ?? speaker.x_handle ?? "",
            podcastSlug: podcast.slug,
            podcastName: podcast.name,
            podcastImageUrl: podcast.image_url,
            guestName: `${speaker.first_name ?? ""} ${speaker.last_name ?? ""}`.trim() || speakerName,
            guestImageUrl: speaker.image_url ?? undefined,
            guestSlug: speaker.slug ?? undefined,
          }}
        />
      </SheetContent>
    </Sheet>
  );
}
