"use client";

import React from "react";
import { Copy, Download, Share2, Twitter } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TopicData } from "./types";

interface ShareTopicButtonProps {
  data: TopicData;
  className?: string;
}

function buildShareUrl(topicId: string): string {
  if (typeof window === "undefined") {
    return `https://dlogos.com/prototypes/zeitgeist-topics/${topicId}`;
  }
  return `${window.location.origin}/prototypes/zeitgeist-topics/${topicId}`;
}

/** Share menu for a topic — mirrors the debate prototype's ShareDebateButton:
 *  X / Copy link / Download image, with toasts on success. Sits in the
 *  detail page's top-right slot. */
export function ShareTopicButton({ data, className = "" }: ShareTopicButtonProps) {
  const shareUrl = React.useMemo(() => buildShareUrl(data.id), [data.id]);
  const shareText = React.useMemo(
    () => `${data.question} — fans are pushing this onto the podcast feed on dLogos.`,
    [data.question]
  );

  const onPostX = () => {
    const params = new URLSearchParams({ text: shareText, url: shareUrl });
    window.open(
      `https://twitter.com/intent/tweet?${params.toString()}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const onCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.message("Link copied", {
        description: "Anyone who clicks it lands on this topic.",
        position: "bottom-right",
        duration: 3000,
      });
    } catch {
      toast.error("Couldn't copy link", { position: "bottom-right" });
    }
  };

  const onDownload = () => {
    toast.message("Image download coming soon", {
      description: "We'll wire the generated share card here.",
      position: "bottom-right",
      duration: 3000,
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Share this topic"
          className={`inline-flex items-center gap-1.5 rounded-full border border-violet-400/50 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 transition hover:bg-violet-100 dark:border-violet-400/30 dark:bg-neutral-900/40 dark:text-violet-300 dark:hover:bg-violet-400/10 ${className}`}
        >
          <Share2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Share</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-52 border border-neutral-200 bg-white text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
      >
        <DropdownMenuItem
          onClick={onPostX}
          className="cursor-pointer focus:bg-neutral-100 focus:text-neutral-900 dark:focus:bg-neutral-900 dark:focus:text-white"
        >
          <Twitter className="mr-2 h-4 w-4 text-sky-500 dark:text-sky-400" />
          Post on X
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={onCopyLink}
          className="cursor-pointer focus:bg-neutral-100 focus:text-neutral-900 dark:focus:bg-neutral-900 dark:focus:text-white"
        >
          <Copy className="mr-2 h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          Copy link
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={onDownload}
          className="cursor-pointer focus:bg-neutral-100 focus:text-neutral-900 dark:focus:bg-neutral-900 dark:focus:text-white"
        >
          <Download className="mr-2 h-4 w-4 text-violet-600 dark:text-violet-400" />
          Download image
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
