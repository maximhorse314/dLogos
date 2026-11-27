"use client";

import React, { useCallback, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import type { ConversationData } from "./types";

interface RallyCardProps {
  data: ConversationData;
}

/**
 * Prototype twin of RallyToolkitCard: copy-your-unique-link primary action +
 * X / Reddit intents + a "Share custom template" jump to the share section.
 */
export function RallyCard({ data }: RallyCardProps) {
  const [copied, setCopied] = useState(false);

  const shareUrl = () =>
    typeof window === "undefined" ? "" : `${window.location.origin}${window.location.pathname}?ref=you`;
  const shareText = `Help make this happen: ${data.speakerA.name} and ${data.speakerB.name} in one conversation. Vote via @dLogosxyz`;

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
    const text = `${shareText} ${shareUrl()}`;
    window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  const handleShareReddit = () => {
    const title = `Help get ${data.speakerA.name} and ${data.speakerB.name} in one conversation`;
    window.open(
      `https://www.reddit.com/r/podcasts/submit?title=${encodeURIComponent(title)}&url=${encodeURIComponent(shareUrl())}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const handleCustomTemplate = () => {
    document.getElementById("share")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm">
      <div className="space-y-4 p-5">
        <div className="space-y-1">
          <p className="text-[10px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Rally Toolkit
          </p>
          <p className="text-xs leading-snug text-gray-600 dark:text-gray-400">
            Bring more supporters in! Every share carries your unique link.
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

          <button
            type="button"
            onClick={handleShareReddit}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 py-2.5 text-sm font-medium text-gray-700 transition-all hover:bg-gray-50 dark:border-dld-white/10 dark:text-gray-200 dark:hover:bg-dld-white/[0.05]"
          >
            <Icon variant="reddit" className="h-4 w-4 text-[#FF4500]" />
            Share to Reddit
          </button>

          <button
            type="button"
            onClick={handleCustomTemplate}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 py-2.5 text-sm font-medium text-gray-700 transition-all hover:bg-gray-50 dark:border-dld-white/10 dark:text-gray-200 dark:hover:bg-dld-white/[0.05]"
          >
            Share custom template
          </button>
        </div>
      </div>
    </div>
  );
}
