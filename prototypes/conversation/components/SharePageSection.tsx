"use client";

import React from "react";
import { Copy, Facebook, Instagram, MessageCircle, Share2 } from "lucide-react";
import { toast } from "sonner";
import type { ConversationData } from "./types";
import { DuoRingAvatar } from "./DuoRingAvatar";
import { SectionShell } from "./SectionShell";

interface SharePageSectionProps {
  data: ConversationData;
}

function XGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function pageUrl(): string {
  return typeof window === "undefined" ? "" : window.location.href;
}

function ShareButton({
  label,
  circleClassName,
  onClick,
  children,
}: {
  label: string;
  circleClassName: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} className="flex flex-col items-center gap-2.5">
      <span
        className={`flex h-16 w-16 items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95 ${circleClassName}`}
      >
        {children}
      </span>
      <span className="font-dm-sans text-sm text-gray-700 dark:text-gray-300">{label}</span>
    </button>
  );
}

export function SharePageSection({ data }: SharePageSectionProps) {
  const shareText = `Vote to get ${data.speakerA.name} and ${data.speakerB.name} in one conversation on dLogos`;

  const onCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(pageUrl());
      toast.message("Link copied", {
        description: `Send it to someone who needs ${data.title} to happen.`,
        position: "bottom-right",
        duration: 3000,
      });
    } catch {
      toast.error("Couldn't copy link", { position: "bottom-right" });
    }
  };

  const notWired = (surface: string) => {
    toast.message(`${surface} sharing isn't wired in this prototype`, {
      description: "On the real page this opens the share flow.",
      position: "bottom-right",
      duration: 3000,
    });
  };

  const openIntent = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <SectionShell
      id="share"
      kicker="Spread the word"
      title="Share this page"
      subtitle="Share this far and wide with anyone who would want this episode to happen!"
    >
      <div className="grid items-center gap-8 lg:grid-cols-2">
        {/* Share-card preview */}
        <div className="rounded-2xl border border-dld-violet/40 bg-[#0b0714] p-6 text-center">
          <div className="font-author text-lg font-bold leading-snug text-white sm:text-xl">
            Get <span className="text-rose-400">{data.speakerA.name}</span> and{" "}
            <span className="text-blue-400">{data.speakerB.name}</span> in one conversation
          </div>
          <div className="mt-5 flex items-center justify-center gap-4">
            <DuoRingAvatar duo="A" src={data.speakerA.image} alt={data.speakerA.name} size={72} sizeClassName="h-16 w-16 sm:h-[72px] sm:w-[72px]" glow={false} />
            <span className="font-author select-none bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-2xl font-black italic text-transparent" aria-hidden>
              ×
            </span>
            <DuoRingAvatar duo="B" src={data.speakerB.image} alt={data.speakerB.name} size={72} sizeClassName="h-16 w-16 sm:h-[72px] sm:w-[72px]" glow={false} />
          </div>
          <div className="mt-5 flex items-center justify-center">
            <span className="rounded-lg border border-dld-gold2/70 px-5 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-dld-gold2">
              Vote now
            </span>
          </div>
          <div className="mt-4 text-right text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-600">
            dLogos
          </div>
        </div>

        {/* Platform buttons */}
        <div className="grid grid-cols-3 justify-items-center gap-x-4 gap-y-6">
          <ShareButton label="Copy link" circleClassName="bg-dld-violet text-white" onClick={onCopyLink}>
            <Copy className="h-6 w-6" aria-hidden />
          </ShareButton>
          <ShareButton
            label="Share"
            circleClassName="bg-gray-800 text-white dark:bg-dld-white/10"
            onClick={() => notWired("System")}
          >
            <Share2 className="h-6 w-6" aria-hidden />
          </ShareButton>
          <ShareButton
            label="Instagram"
            circleClassName="bg-gradient-to-tr from-amber-400 via-pink-500 to-fuchsia-500 text-white"
            onClick={() => notWired("Instagram")}
          >
            <Instagram className="h-6 w-6" aria-hidden />
          </ShareButton>
          <ShareButton
            label="WhatsApp"
            circleClassName="bg-emerald-500 text-white"
            onClick={() => openIntent(`https://wa.me/?text=${encodeURIComponent(`${shareText} ${pageUrl()}`)}`)}
          >
            <MessageCircle className="h-6 w-6" aria-hidden />
          </ShareButton>
          <ShareButton
            label="Facebook"
            circleClassName="bg-blue-600 text-white"
            onClick={() => openIntent(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pageUrl())}`)}
          >
            <Facebook className="h-6 w-6" aria-hidden />
          </ShareButton>
          <ShareButton
            label="X"
            circleClassName="bg-black text-white ring-1 ring-white/20"
            onClick={() =>
              openIntent(
                `https://twitter.com/intent/tweet?${new URLSearchParams({ text: shareText, url: pageUrl() }).toString()}`
              )
            }
          >
            <XGlyph className="h-5 w-5" />
          </ShareButton>
        </div>
      </div>
    </SectionShell>
  );
}
