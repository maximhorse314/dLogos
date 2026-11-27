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
import type { DebateData, Side } from "./types";
import { debateToastClassName } from "./toastTheme";

interface ShareDebateButtonProps {
  data: DebateData;
  /** If provided, the share copy + link are tagged with this side. */
  side?: Side;
  /** Visual variant — "ghost" sits inside the navbar, "chip" sits on the pot cards. */
  variant?: "ghost" | "chip";
  /** Optional label shown next to the icon. Hidden by default. */
  label?: string;
  className?: string;
}

function buildShareUrl(side?: Side): string {
  if (typeof window === "undefined") {
    return "https://dlogos.com/prototypes/debate";
  }
  // Use the current pathname so /prototypes/debate and /prototypes/debate-2
  // each share their own page (rather than always linking back to the first).
  const path = window.location.pathname.startsWith("/prototypes/debate")
    ? window.location.pathname
    : "/prototypes/debate";
  const url = new URL(window.location.origin + path);
  if (side) url.searchParams.set("side", side);
  return url.toString();
}

function buildShareText(data: DebateData, side?: Side): string {
  if (!side) {
    return `Backing the debate: "${data.motion}" — pot is $${Math.round((data.potCentsA + data.potCentsB) / 100).toLocaleString()} and growing.`;
  }
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  return `I'm backing ${speaker.name} in the debate: "${data.motion}". Pick your corner →`;
}

export function ShareDebateButton({
  data,
  side,
  variant = "ghost",
  label,
  className = "",
}: ShareDebateButtonProps) {
  const shareUrl = React.useMemo(() => buildShareUrl(side), [side]);
  const shareText = React.useMemo(() => buildShareText(data, side), [data, side]);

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
        description: side
          ? `Side-tagged: backing ${(side === "A" ? data.speakerA : data.speakerB).name}.`
          : "Anyone who clicks it lands on the debate.",
        position: "bottom-right",
        duration: 3000,
        className: debateToastClassName(),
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
      className: debateToastClassName(),
    });
  };

  const triggerClasses =
    variant === "chip"
      ? "inline-flex items-center justify-center rounded-full border border-neutral-300 bg-white/80 p-1.5 text-neutral-500 transition hover:border-neutral-500 hover:text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900/80 dark:text-neutral-400 dark:hover:border-neutral-500 dark:hover:text-white"
      : "inline-flex items-center gap-1.5 rounded-full border border-amber-400/60 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-100 dark:border-amber-400/30 dark:bg-neutral-900/40 dark:text-amber-300 dark:hover:bg-amber-400/10";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={label ?? "Share this debate"}
          className={`${triggerClasses} ${className}`}
        >
          <Share2 className="h-3.5 w-3.5" />
          {label && <span>{label}</span>}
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
