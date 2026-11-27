"use client";

import { useCallback, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Share2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { cn } from "@/utils/utils";
import type { ShareSheetSpec } from "@/app/_shared/share/ShareSheet";

// The sheet, and useShare behind it, load on the first click, not with the page.
const ShareSheet = dynamic(() => import("@/app/_shared/share/ShareSheet").then((m) => m.ShareSheet), { ssr: false });

/**
 * Share through the app's one chokepoint: ShareSheet → useShare → the share_v1:* capture. The link
 * is the speaker's live profile on dlogos.xyz, since this prototype route 404s there.
 */
export function ShareButton({
  spec,
  preview,
  previewTitle,
  previewDescription,
  className,
}: {
  spec: ShareSheetSpec;
  preview: ReactNode;
  previewTitle: string;
  previewDescription: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" onClick={show} className={cn(buttonVariants({ variant: "secondary", size: "lg" }), className)}>
        <Share2 className="h-4 w-4" aria-hidden />
        Share
      </button>
      {open ? (
        <ShareSheet
          label="Share speaker"
          spec={spec}
          preview={preview}
          previewTitle={previewTitle}
          previewDescription={previewDescription}
          onClose={hide}
        />
      ) : null}
    </>
  );
}
