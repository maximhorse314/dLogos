"use client";

import React from "react";
import { Clapperboard, Download, Link2, Play, Scissors, Share2, X } from "lucide-react";
import { GlassCard, GoldRingAvatar, V3SectionHeader } from "@/components/v3";
import type { EpisodeData, KeyMoment, SponsorBrand } from "./types";
import { useEpisodePlayer } from "./playerContext";

// X (Twitter) glyph. lucide's Twitter is the old bird, so use the wordmark X.
function XGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.66l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
    </svg>
  );
}

/** Default share-icon cluster shown on every clip/moment. */
function ClipShareIcons({ onClip }: { onClip?: () => void }) {
  const iconBtn = "rounded-md p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-dld-violet dark:hover:bg-dld-white/[0.06]";
  return (
    <div className="flex items-center gap-0.5">
      <button type="button" aria-label="Post on X" className={iconBtn}><XGlyph className="h-3.5 w-3.5" /></button>
      <button type="button" aria-label="Copy link" className={iconBtn}><Link2 className="h-3.5 w-3.5" /></button>
      <button type="button" aria-label="Download clip" onClick={onClip} className={iconBtn}><Download className="h-3.5 w-3.5" /></button>
      <button type="button" aria-label="Share" onClick={onClip} className={iconBtn}><Share2 className="h-3.5 w-3.5" /></button>
    </div>
  );
}

export function KeyMomentsSection({ data }: { data: EpisodeData }) {
  const { seek } = useEpisodePlayer();
  const [clip, setClip] = React.useState<KeyMoment | null>(null);
  const presenting = data.sponsors.find((s) => s.tier === "presenting") ?? data.sponsors[0];

  return (
    <section id="moments" className="scroll-mt-28 py-10 sm:py-12">
      <V3SectionHeader title="The moments that mattered" subtitle="AI-extracted key moments. Tap to seek, or cut a shareable clip.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {data.keyMoments.map((m) => (
            <GlassCard key={m.id} className="flex flex-col overflow-hidden !p-0">
              <button type="button" onClick={() => seek(m.seconds)} className="group/thumb relative aspect-video w-full overflow-hidden bg-neutral-900">
                {m.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.image} alt="" className="absolute inset-0 h-full w-full object-cover object-[center_22%] transition duration-300 group-hover:scale-105" />
                )}
                {/* brand tint + legibility scrim */}
                <span className={`absolute inset-0 bg-gradient-to-br ${m.thumbGradient} mix-blend-multiply`} />
                <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/20" />
                <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-white">{m.timestamp}</span>
                <span className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-gray-900 opacity-0 shadow-lg transition group-hover:opacity-100">
                  <Play className="ml-0.5 h-4 w-4" />
                </span>
              </button>
              <div className="flex flex-1 flex-col p-3">
                <h3 className="text-sm font-bold leading-snug text-gray-900 dark:text-white">{m.title}</h3>
                <p className="mt-1 flex-1 text-xs leading-relaxed text-gray-500">{m.blurb}</p>
                <div className="mt-2.5 flex items-center justify-between border-t border-gray-100 pt-2.5 dark:border-dld-white/5">
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => seek(m.seconds)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-600 transition hover:text-dld-violet dark:text-gray-300">
                      <Play className="h-3 w-3" /> Play
                    </button>
                    <button type="button" onClick={() => setClip(m)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-dld-gold2 transition hover:text-dld-gold3">
                      <Scissors className="h-3 w-3" /> Cut a clip
                    </button>
                  </div>
                  <ClipShareIcons onClip={() => setClip(m)} />
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      </V3SectionHeader>

      {clip && <ClipStudioModal moment={clip} data={data} sponsor={presenting} onClose={() => setClip(null)} />}
    </section>
  );
}

function ClipStudioModal({ moment, data, sponsor, onClose }: { moment: KeyMoment; data: EpisodeData; sponsor: SponsorBrand; onClose: () => void }) {
  const [, guest] = data.speakers;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="relative w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-dld-white/10 dark:bg-[#0d0718]" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Close clip studio" className="absolute right-3 top-3 text-gray-400 transition hover:text-gray-900 dark:hover:text-white">
          <X className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-dld-gold2">
          <Clapperboard className="h-3.5 w-3.5" />
          Clip studio
        </div>
        <div className="mx-auto mt-3 w-44">
          <div className={`relative overflow-hidden rounded-xl bg-gradient-to-br ${moment.thumbGradient}`} style={{ aspectRatio: "9 / 16" }}>
            <div className="absolute inset-0 bg-black/30" />
            <div className="absolute left-2 top-2 flex items-center gap-1.5">
              <GoldRingAvatar name={guest.name} imageUrl={guest.image} size="sm" />
              <span className="text-[8px] font-bold text-white">{guest.name}</span>
            </div>
            <div className="absolute inset-x-2 bottom-12 text-center">
              <span className="rounded bg-black/55 px-1 py-0.5 text-[10px] font-extrabold leading-tight text-white shadow">{moment.title}</span>
            </div>
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/55 px-2 py-1.5">
              <span className="text-[7px] font-bold uppercase tracking-[0.14em] text-dld-gold2">dLogos</span>
              <span className="inline-flex items-center gap-1 rounded-[2px] bg-white px-1 py-0.5">
                {sponsor.logoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={sponsor.logoUrl} alt="" className="h-2.5 w-2.5 object-contain" />
                )}
                <span className="text-[6px] font-black uppercase tracking-[0.1em] text-neutral-800">{sponsor.name}</span>
              </span>
            </div>
          </div>
        </div>
        <p className="mt-3 text-center text-[11px] text-gray-500">{moment.timestamp} · auto-captioned · sponsor-etched</p>
        <div className="mt-3 grid grid-cols-4 gap-2">
          <button type="button" className="flex flex-col items-center gap-1 rounded-lg border border-gray-200 py-2 text-[10px] font-semibold text-gray-600 transition hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-300">
            <XGlyph className="h-4 w-4" /> Post
          </button>
          <button type="button" className="flex flex-col items-center gap-1 rounded-lg border border-gray-200 py-2 text-[10px] font-semibold text-gray-600 transition hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-300">
            <Link2 className="h-4 w-4" /> Copy
          </button>
          <button type="button" className="flex flex-col items-center gap-1 rounded-lg border border-gray-200 py-2 text-[10px] font-semibold text-gray-600 transition hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-300">
            <Share2 className="h-4 w-4" /> Share
          </button>
          <button type="button" className="flex flex-col items-center gap-1 rounded-lg bg-dld-violet py-2 text-[10px] font-semibold text-white transition hover:opacity-90">
            <Download className="h-4 w-4" /> Save
          </button>
        </div>
      </div>
    </div>
  );
}
