"use client";

import React, { useCallback, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import type { GatheringData } from "./types";

interface InviteCardProps {
  data: GatheringData;
}

/** Rally-toolkit twin for the gathering: bring someone to Kyoto. */
export function InviteCard({ data }: InviteCardProps) {
  const [copied, setCopied] = useState(false);

  const shareUrl = () =>
    typeof window === "undefined" ? "" : `${window.location.origin}${window.location.pathname}?ref=you`;
  const shareText = `${data.title}, live in ${data.venue.area}, ${data.venue.city}. ${data.dateLabel}. Seats are almost gone via @dLogosxyz`;

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      setCopied(true);
      toast.success("Unique link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy link. Try again");
    }
  }, []);

  const handleShareX = () => {
    window.open(
      `https://x.com/intent/post?text=${encodeURIComponent(`${shareText} ${shareUrl()}`)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm">
      <div className="space-y-4 p-5">
        <div className="space-y-1">
          <p className="text-[10px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Bring someone
          </p>
          <p className="text-xs leading-snug text-gray-600 dark:text-gray-400">
            The best conversations are the ones you drag a friend to. Every share carries your unique link.
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleCopy}
            className={`flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold shadow-sm transition-all ${
              copied ? "bg-green-500 text-white" : "bg-dld-violet text-white hover:bg-dld-violet/90"
            }`}
          >
            {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
            {copied ? "Copied!" : "Copy unique link"}
          </button>
          <button
            type="button"
            onClick={handleShareX}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 py-2.5 text-sm font-medium text-gray-700 transition-all hover:bg-gray-50 dark:border-dld-white/10 dark:text-gray-200 dark:hover:bg-dld-white/[0.05]"
          >
            <Icon variant="x" className="h-4 w-4" />
            Share to X
          </button>
        </div>
      </div>
    </div>
  );
}
