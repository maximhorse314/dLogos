"use client";

import React from "react";
import { ImageDown, Share2, Twitter } from "lucide-react";
import type { SponsoredNominationData, SponsorBrand } from "./types";
import { BlinkerArrow } from "./BlinkerArrow";

interface SharePreviewSectionProps {
  data: SponsoredNominationData;
}

/**
 * Mocked 1200×630 OG share card rendered live in the page. Sponsor wordmarks
 * sit "etched" at the bottom strip — that's the placement sponsors get when
 * the card is generated server-side at /api/v2/share-cards/<id>.png (the real
 * endpoint will mirror this layout pixel-for-pixel).
 *
 * Renders responsively via an inner aspect-ratio box scaled to fit. We use
 * inline SVG-friendly absolute positioning so the proportions match the
 * static OG image when generated.
 */
export function SharePreviewSection({ data }: SharePreviewSectionProps) {
  const { speaker, podcast, title, sponsors } = data;
  // Presenting sponsor gets a slightly larger slot on the etched strip.
  const presenting = sponsors.find((s) => s.tier === "presenting");
  const rest = sponsors.filter((s) => s.tier !== "presenting");

  return (
    <section className="border-t border-neutral-200 px-6 py-12 dark:border-neutral-900">
      <div className="mx-auto max-w-4xl">
        <div className="text-center">
          <div className="text-xs uppercase tracking-[0.16em] text-neutral-500">Share card</div>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
            Sponsors get etched into every share.
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-neutral-500">
            Every social embed, every X post, every link preview — sponsor wordmarks ride along on the open-graph card.
          </p>
        </div>

        {/* OG card mock — 1200×630 aspect, scaled. Backdrop matches the
            generated image so designers can copy/paste layout reference. */}
        <div className="mt-7 overflow-hidden rounded-2xl border border-neutral-200 shadow-xl dark:border-neutral-800">
          <div className="relative aspect-[1200/630] w-full bg-neutral-950 text-white">
            {/* gradient background */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 20% 30%, rgba(245,158,11,0.25), transparent 55%), radial-gradient(circle at 80% 20%, rgba(124,58,237,0.25), transparent 55%), linear-gradient(135deg, #0a0a0a, #161616)",
              }}
            />

            {/* dLogos eyebrow */}
            <div className="absolute left-[4%] top-[5%] flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300 sm:text-xs">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
              dLogos · Sponsored nomination
            </div>

            {/* Pairing portraits */}
            <div className="absolute left-[4%] top-[18%] flex items-center gap-[3%] sm:gap-4">
              <div className="aspect-square h-[clamp(60px,15vw,140px)] overflow-hidden rounded-full bg-gradient-to-br from-amber-400 to-orange-500 p-[3px]">
                <div className="h-full w-full overflow-hidden rounded-full bg-neutral-950 p-[2px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={speaker.image} alt="" className="h-full w-full rounded-full object-cover" />
                </div>
              </div>
              <BlinkerArrow size="lg" />
              <div
                className="aspect-square h-[clamp(60px,15vw,140px)] overflow-hidden rounded-xl p-[3px]"
                style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
              >
                <div className="h-full w-full overflow-hidden rounded-[8px] bg-neutral-950 p-[2px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={podcast.image} alt="" className="h-full w-full rounded-[6px] object-cover" />
                </div>
              </div>
            </div>

            {/* Title */}
            <div className="absolute left-[4%] right-[4%] top-[55%]">
              <div className="font-author line-clamp-2 text-[clamp(18px,4.2vw,44px)] font-extrabold leading-[1.05] tracking-tight text-white">
                {title}
              </div>
              <div className="mt-[1%] text-[clamp(10px,1.6vw,16px)] text-neutral-400">
                {speaker.name} on {podcast.name} · Funded by fans + sponsors
              </div>
            </div>

            {/* SPONSOR ETCH STRIP — bottom 18% of the card */}
            <div className="absolute inset-x-0 bottom-0 border-t border-amber-400/30 bg-black/50 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2 px-[3%] py-[1.5%]">
                <div className="flex items-center gap-2">
                  <span className="text-[clamp(7px,1.1vw,11px)] font-bold uppercase tracking-[0.18em] text-amber-300">
                    Presented by
                  </span>
                  {presenting && <EtchedWordmark sponsor={presenting} variant="presenting" />}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-[1.5%]">
                  {rest.map((s) => (
                    <EtchedWordmark key={s.id} sponsor={s} variant="row" />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Caption + share actions */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-neutral-500">
            Preview · 1200×630 · generated server-side when fans share the page.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:border-amber-400 hover:text-amber-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-amber-400/50 dark:hover:text-amber-300"
            >
              <Twitter className="h-3.5 w-3.5" />
              Post on X
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:border-amber-400 hover:text-amber-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-amber-400/50 dark:hover:text-amber-300"
            >
              <ImageDown className="h-3.5 w-3.5" />
              Download PNG
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 transition hover:border-amber-400 hover:text-amber-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-amber-400/50 dark:hover:text-amber-300"
            >
              <Share2 className="h-3.5 w-3.5" />
              Copy embed
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function EtchedWordmark({ sponsor, variant }: { sponsor: SponsorBrand; variant: "presenting" | "row" }) {
  const heightClass = variant === "presenting" ? "h-[clamp(24px,4.2vw,40px)]" : "h-[clamp(16px,2.8vw,26px)]";
  const fontSize = variant === "presenting" ? "text-[clamp(9px,1.6vw,15px)]" : "text-[clamp(7px,1.1vw,11px)]";
  const labelSize = variant === "presenting" ? "text-[clamp(7px,1.1vw,11px)]" : "text-[clamp(6px,0.85vw,9px)]";

  if (sponsor.logoUrl) {
    return (
      <span
        className={`inline-flex items-center gap-[clamp(2px,0.4vw,5px)] rounded-[3px] bg-white px-[clamp(3px,0.6vw,6px)] py-[clamp(1px,0.25vw,3px)] ${heightClass}`}
        style={{ border: sponsor.accentColor ? `1px solid ${sponsor.accentColor}` : "1px solid rgba(0,0,0,0.1)" }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={sponsor.logoUrl}
          alt={`${sponsor.name} logo`}
          className="aspect-square h-full w-auto object-contain"
        />
        <span className={`font-extrabold uppercase tracking-[0.1em] text-neutral-800 ${labelSize}`}>
          {sponsor.name}
        </span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-[3px] px-[clamp(4px,0.7vw,8px)] font-black uppercase tracking-[0.12em] ${heightClass} ${fontSize}`}
      style={{
        background: sponsor.bgColor,
        color: sponsor.fgColor,
        border: sponsor.accentColor ? `1px solid ${sponsor.accentColor}` : "none",
      }}
    >
      {sponsor.name}
    </span>
  );
}
