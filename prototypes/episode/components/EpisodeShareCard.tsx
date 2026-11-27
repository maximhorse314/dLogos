"use client";

import React from "react";
import { ImageDown, Share2, Twitter } from "lucide-react";
import { GoldRingAvatar, PodcastGradientBorder, V3SectionHeader } from "@/components/v3";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import type { EpisodeData, SponsorBrand } from "./types";

export function EpisodeShareCard({ data }: { data: EpisodeData }) {
  const guest = data.speakers[1] ?? data.speakers[0];
  const presenting = data.sponsors.find((s) => s.tier === "presenting") ?? data.sponsors[0];
  const rest = data.sponsors.filter((s) => s.id !== presenting.id);

  return (
    <section className="scroll-mt-28 py-10 sm:py-12">
      <V3SectionHeader title="Built to travel" subtitle="Every share carries the conversation, the fans who funded it, and the sponsors, etched in.">
        <div className="overflow-hidden rounded-2xl border border-gray-200 shadow-lg shadow-dld-violet/10 dark:border-dld-white/10">
          <div className="relative aspect-[1200/630] w-full bg-neutral-950 text-white">
            <div
              className="absolute inset-0"
              style={{ background: "radial-gradient(circle at 22% 32%, rgba(130,107,255,0.28), transparent 55%), radial-gradient(circle at 80% 22%, rgba(124,58,237,0.22), transparent 55%), linear-gradient(135deg,#0b0b12,#15151f)" }}
            />
            <div className="absolute left-[4%] top-[5%] flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-dld-gold2 sm:text-xs">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-dld-gold2" />
              dLogos · Fan-shaped episode
            </div>
            <div className="absolute left-[4%] top-[17%] flex items-center gap-[3%]">
              <GoldRingAvatar name={guest.name} imageUrl={guest.image} size="xl" />
              <BlinkerArrow size="lg" duration={4000} />
              <div className="h-[clamp(56px,14vw,112px)] w-[clamp(56px,14vw,112px)]">
                <PodcastGradientBorder>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={data.podcast.image} alt={data.podcast.name} className="h-full w-full rounded-[10px] object-cover" />
                </PodcastGradientBorder>
              </div>
            </div>
            <div className="absolute inset-x-[4%] top-[52%]">
              <div className="font-author line-clamp-2 text-[clamp(16px,3.6vw,40px)] font-extrabold leading-[1.05] tracking-tight">{data.title}</div>
              <div className="mt-[1%] text-[clamp(9px,1.5vw,15px)] text-white/55">{guest.name} on {data.podcast.name} · Ep {data.episodeNumber}</div>
            </div>
            <div className="absolute inset-x-0 bottom-0 border-t border-dld-gold2/30 bg-black/50 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2 px-[3%] py-[1.5%]">
                <div className="flex items-center gap-2">
                  <span className="text-[clamp(7px,1.1vw,11px)] font-bold uppercase tracking-[0.18em] text-dld-gold2">Presented by</span>
                  <EtchedLogo sponsor={presenting} big />
                </div>
                <div className="flex flex-wrap items-center justify-end gap-[1.5%]">
                  {rest.map((s) => (
                    <EtchedLogo key={s.id} sponsor={s} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-gray-500">Preview · 1200×630 · generated server-side on share.</p>
          <div className="flex items-center gap-2">
            {[{ icon: Twitter, label: "Post on X" }, { icon: ImageDown, label: "Download" }, { icon: Share2, label: "Copy embed" }].map(({ icon: Icon, label }) => (
              <button key={label} type="button" className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:bg-dld-white/[0.04] dark:text-gray-200">
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>
      </V3SectionHeader>
    </section>
  );
}

function EtchedLogo({ sponsor, big }: { sponsor: SponsorBrand; big?: boolean }) {
  const h = big ? "h-[clamp(24px,4.2vw,40px)]" : "h-[clamp(16px,2.8vw,26px)]";
  const label = big ? "text-[clamp(7px,1.1vw,11px)]" : "text-[clamp(6px,0.85vw,9px)]";
  return (
    <span className={`inline-flex items-center gap-[clamp(2px,0.4vw,5px)] rounded-[3px] bg-white px-[clamp(3px,0.6vw,6px)] py-[clamp(1px,0.25vw,3px)] ${h}`} style={{ border: sponsor.accentColor ? `1px solid ${sponsor.accentColor}` : "1px solid rgba(0,0,0,0.1)" }}>
      {sponsor.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={sponsor.logoUrl} alt="" className="aspect-square h-full w-auto object-contain" />
      )}
      <span className={`font-extrabold uppercase tracking-[0.1em] text-neutral-800 ${label}`}>{sponsor.name}</span>
    </span>
  );
}
