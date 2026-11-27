"use client";

import React, { useState } from "react";
import { Check, MapPin, Ticket } from "lucide-react";
import { toast } from "sonner";
import type { GatheringData, RelatedGathering } from "./types";
import { RingAvatar } from "./RingAvatar";

interface MoreGatheringsSectionProps {
  data: GatheringData;
}

function GatheringCard({
  item,
  interested,
  onInterested,
}: {
  item: RelatedGathering;
  interested: boolean;
  onInterested: () => void;
}) {
  return (
    <div className="flex flex-col rounded-2xl border border-gray-200 bg-white p-6 text-center transition-all duration-300 hover:border-dld-violet/30 hover:shadow-md dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm dark:hover:shadow-none">
      <div className="flex items-center justify-center gap-3">
        <RingAvatar src={item.imageA} alt={item.nameA} size={72} sizeClassName="h-[72px] w-[72px]" glow={false} />
        <span
          className="font-author select-none bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-2xl font-black italic text-transparent"
          aria-hidden
        >
          ×
        </span>
        <RingAvatar src={item.imageB} alt={item.nameB} size={72} sizeClassName="h-[72px] w-[72px]" glow={false} />
      </div>

      <div className="mt-4 text-base font-bold text-gray-900 dark:text-white">
        {item.nameA} <span className="text-dld-gold2">×</span> {item.nameB}
      </div>
      <div className="mt-1.5 flex items-center justify-center gap-1.5 text-xs font-medium text-violet-600 dark:text-violet-300">
        <MapPin className="h-3 w-3 flex-shrink-0" aria-hidden />
        {item.locationLine}
      </div>
      <p className="font-dm-sans mt-2 flex-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        {item.topicLine}
      </p>
      <div className="mt-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">
        {item.seatsText}
      </div>

      <button
        type="button"
        onClick={onInterested}
        disabled={interested}
        className={`font-author mt-4 flex w-full items-center justify-center gap-2 rounded-lg py-3 text-sm font-bold transition-all duration-200 ${
          interested
            ? "bg-dld-violet/20 text-dld-violet"
            : "gradient-btn relative overflow-hidden bg-dld-violet text-white active:scale-95"
        }`}
      >
        {interested ? <Check className="h-4 w-4" aria-hidden /> : <Ticket className="h-4 w-4" aria-hidden />}
        {interested ? "On the list" : "I'd travel for this"}
      </button>
    </div>
  );
}

export function MoreGatheringsSection({ data }: MoreGatheringsSectionProps) {
  const [interestedIds, setInterestedIds] = useState<ReadonlySet<string>>(new Set());

  const handleInterested = (item: RelatedGathering) => {
    if (interestedIds.has(item.id)) return;
    setInterestedIds((prev) => new Set(prev).add(item.id));
    toast.message(`Noted for ${item.nameA} × ${item.nameB}`, {
      description: `You'll hear first if ${item.locationLine.split(",")[0]} happens.`,
      position: "bottom-right",
      duration: 3500,
    });
  };

  if (data.related.length === 0) return null;

  return (
    <section id="more" className="pb-8 pt-8 sm:pb-14 sm:pt-14">
      <div className="mb-8 h-px bg-gradient-to-r from-transparent via-dld-gold2/60 to-transparent sm:mb-14" />
      <h2 className="font-author text-3xl font-bold leading-tight text-gray-900 dark:text-white sm:text-4xl">
        More Gatherings Taking Shape
      </h2>
      <p className="font-dm-sans mt-1.5 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
        Real rooms, real places. Enough interest books the venue.
      </p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.related.map((item) => (
          <GatheringCard
            key={item.id}
            item={item}
            interested={interestedIds.has(item.id)}
            onInterested={() => handleInterested(item)}
          />
        ))}
      </div>
    </section>
  );
}
