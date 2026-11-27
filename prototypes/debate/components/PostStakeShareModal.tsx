"use client";

import React, { useMemo } from "react";
import { Copy, Download, X } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { DebateData, Side } from "./types";
import { SideRingAvatar } from "./SideRingAvatar";
import { sideGradient } from "./sideTokens";

interface PostStakeShareModalProps {
  data: DebateData;
  open: boolean;
  side: Side | null;
  onClose: () => void;
}

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 40 }).map((_, i) => ({
        id: i,
        left: Math.random() * 100,
        delay: Math.random() * 0.6,
        color: i % 2 === 0 ? "#fb7185" : "#60a5fa",
        rotate: Math.random() * 360,
      })),
    []
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="absolute -top-4 block h-2 w-1.5 animate-[fall_1.6s_ease-in_forwards]"
          style={{
            left: `${p.left}%`,
            background: p.color,
            transform: `rotate(${p.rotate}deg)`,
            animationDelay: `${p.delay}s`,
          }}
        />
      ))}
      <style jsx>{`
        @keyframes fall {
          0% {
            transform: translateY(0) rotate(0deg);
            opacity: 1;
          }
          100% {
            transform: translateY(420px) rotate(720deg);
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}

export function PostStakeShareModal({ data, open, side, onClose }: PostStakeShareModalProps) {
  if (!side) return null;
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  const gradient = sideGradient(side);
  const shareUrl = `https://dlogos.com/prototypes/debate?side=${side}`;
  const shareCopy = `I'm backing ${speaker.name} · ${data.motion} · pot is growing → ${shareUrl}`;
  const onX = () =>
    window.open(
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareCopy)}`,
      "_blank",
      "noopener,noreferrer"
    );
  const onCopy = () => {
    void navigator.clipboard.writeText(shareUrl);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="relative max-w-md overflow-hidden border-neutral-800 bg-neutral-950 p-0 text-white">
        <Confetti />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 z-10 rounded-full p-1 text-neutral-500 hover:bg-neutral-800 hover:text-neutral-200"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative px-6 pt-8">
          <div className="flex items-center justify-center">
            <SideRingAvatar side={side} src={speaker.image} alt={speaker.name} size={120} glow />
          </div>
          <div className="mt-4 text-center text-xs font-semibold uppercase tracking-[0.18em]" style={{ color: side === "A" ? "#fb7185" : "#60a5fa" }}>
            You&apos;re backing
          </div>
          <h2 className="mt-1 text-center text-2xl font-extrabold text-white">{speaker.name}</h2>
          <p className="mt-2 text-center font-author text-base italic text-neutral-400">
            {data.motion}
          </p>
        </div>

        {/* Share-card preview */}
        <div className="mx-6 mt-6 rounded-xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 flex-shrink-0 rounded-full" style={{ background: gradient }} />
            <div className="flex-1 text-left">
              <div className="text-xs uppercase tracking-[0.14em] text-neutral-500">Share card preview</div>
              <div className="text-sm font-semibold text-white">
                {speaker.name} · backed by you
              </div>
              <div className="text-xs text-neutral-500">{data.motion}</div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2 px-6 pb-6">
          <button
            type="button"
            onClick={onX}
            className="rounded-lg bg-neutral-800 px-3 py-2.5 text-xs font-semibold text-white hover:bg-neutral-700"
          >
            Post on X
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="flex items-center justify-center gap-1 rounded-lg bg-neutral-800 px-3 py-2.5 text-xs font-semibold text-white hover:bg-neutral-700"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy link
          </button>
          <button
            type="button"
            disabled
            className="flex items-center justify-center gap-1 rounded-lg bg-neutral-900 px-3 py-2.5 text-xs font-semibold text-neutral-500"
            title="Mock — image generation out of scope for the prototype"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
        </div>

        <div className="px-6 pb-6 text-center text-[11px] text-neutral-600">
          Rally your side — refer 3 friends and we&apos;ll match $5 to your stake. <span className="opacity-60">(placeholder)</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
