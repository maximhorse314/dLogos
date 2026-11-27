"use client";

import React from "react";
import { CalendarDays, MapPin, Users } from "lucide-react";
import type { GatheringData, GatheringSpeaker } from "./types";
import { RingAvatar } from "./RingAvatar";

interface HeroSectionProps {
  data: GatheringData;
  seatsClaimed: number;
}

function SpeakerColumn({ speaker }: { speaker: GatheringSpeaker }) {
  return (
    <div className="flex max-w-[240px] flex-col items-center text-center">
      <RingAvatar
        src={speaker.image}
        alt={speaker.name}
        size={160}
        sizeClassName="h-24 w-24 sm:h-36 sm:w-36"
      />
      <div className="mt-4 text-lg font-bold text-gray-900 dark:text-white sm:text-xl">{speaker.name}</div>
      <div className="font-dm-sans mt-1 text-sm leading-snug text-gray-600 dark:text-gray-400">
        {speaker.roleLine}
      </div>
    </div>
  );
}

function InfoChip({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/45 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm">
      {icon}
      {children}
    </span>
  );
}

/**
 * Event-poster hero: the venue photograph carries the section, with the
 * gathering's facts pinned to its lower edge and the two gold-ring guests
 * stamped over the bottom seam.
 */
export function HeroSection({ data, seatsClaimed }: HeroSectionProps) {
  return (
    <section className="pt-2">
      <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-dld-gold2">
        {data.eyebrow}
      </div>

      <h1 className="font-author mt-3 text-3xl font-bold leading-tight text-gray-900 dark:text-white sm:text-4xl lg:text-5xl">
        {data.speakerA.name}
        <span className="mx-3 bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text italic text-transparent">
          ×
        </span>
        {data.speakerB.name}
      </h1>

      <p className="font-dm-sans mt-4 max-w-2xl text-sm leading-relaxed text-gray-600 dark:text-gray-400 sm:text-base">
        {data.contextLine}
      </p>

      {/* The setting, front and center */}
      <div className="relative mt-8 overflow-hidden rounded-2xl border border-gray-200 dark:border-dld-white/10">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={data.heroImage}
          alt={`${data.venue.area}, ${data.venue.city}`}
          className="aspect-[16/8] w-full object-cover sm:aspect-[21/9]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-2 p-4 sm:p-5">
          <InfoChip icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}>
            {data.dateLabel}
          </InfoChip>
          <InfoChip icon={<MapPin className="h-3.5 w-3.5" aria-hidden />}>
            {data.venue.name} · {data.venue.area}, {data.venue.city}
          </InfoChip>
          <InfoChip icon={<Users className="h-3.5 w-3.5" aria-hidden />}>
            {seatsClaimed} of {data.capacity} seats claimed
          </InfoChip>
        </div>
      </div>

      {/* The guests of honor */}
      <div className="flex items-center justify-center gap-3 pb-6 pt-10 sm:gap-10">
        <SpeakerColumn speaker={data.speakerA} />
        <div
          className="dld-x-stamp font-author select-none bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-4xl font-black italic text-transparent sm:text-6xl"
          aria-hidden
        >
          ×
          <style jsx>{`
            .dld-x-stamp {
              animation: dld-x-in 600ms cubic-bezier(0.18, 0.8, 0.32, 1.2) both;
              animation-delay: 320ms;
              filter: drop-shadow(0 0 24px rgba(255, 204, 95, 0.35));
            }
            @keyframes dld-x-in {
              0%   { transform: scale(0.4) rotate(-12deg); opacity: 0; }
              60%  { transform: scale(1.25) rotate(3deg); opacity: 1; }
              100% { transform: scale(1) rotate(0deg); opacity: 1; }
            }
            @media (prefers-reduced-motion: reduce) {
              .dld-x-stamp { animation: none; }
            }
          `}</style>
        </div>
        <SpeakerColumn speaker={data.speakerB} />
      </div>
    </section>
  );
}
