"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { Check, Crown, Megaphone, Plus } from "lucide-react";
import type { ConversationData, ConversationVenue } from "./types";
import { SectionShell } from "./SectionShell";

interface VenuesSectionProps {
  data: ConversationData;
  venues: ConversationVenue[];
  /** Venue the current user is calling for (radio semantics), if any. */
  chosenVenueId: string | null;
  onVoteVenue: (id: string) => void;
}

function VenueCard({
  venue,
  leading,
  chosen,
  onVote,
}: {
  venue: ConversationVenue;
  leading: boolean;
  chosen: boolean;
  onVote: () => void;
}) {
  const podcastUrl = venue.slug ? `/podcasts/${venue.slug}` : undefined;

  return (
    <div className="relative flex flex-col rounded-xl border border-gray-200 bg-white p-4 transition-all duration-300 hover:border-dld-violet/30 hover:shadow-md dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm dark:hover:shadow-none">
      {leading && (
        <div className="absolute -top-2.5 left-3 flex items-center gap-1 rounded-full bg-dld-gold2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-dld-black">
          <Crown className="h-3 w-3" aria-hidden />
          Leading
        </div>
      )}

      <div className="flex items-center gap-3">
        {/* Podcast artwork with the canonical purple gradient border */}
        <div
          className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg p-[2px]"
          style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
        >
          {podcastUrl ? (
            <Link href={podcastUrl} className="block h-full w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={venue.image} alt={venue.name} className="h-full w-full rounded-[6px] object-cover" />
            </Link>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={venue.image} alt={venue.name} className="h-full w-full rounded-[6px] object-cover" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          {podcastUrl ? (
            <Link href={podcastUrl}>
              <h3 className="line-clamp-2 text-sm font-semibold text-gray-900 hover:text-dld-violet dark:text-white">
                {venue.name}
              </h3>
            </Link>
          ) : (
            <h3 className="line-clamp-2 text-sm font-semibold text-gray-900 dark:text-white">{venue.name}</h3>
          )}
          <p className="mt-0.5 truncate text-xs text-gray-500">
            {venue.host} · {venue.listenersText}
          </p>
        </div>
      </div>

      <p className="font-dm-sans mt-3 flex-1 text-xs leading-relaxed text-gray-600 dark:text-gray-400">
        {venue.fit}
      </p>

      <button
        type="button"
        onClick={onVote}
        aria-pressed={chosen}
        className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
          chosen
            ? "bg-dld-violet text-white"
            : "border border-violet-400/30 bg-violet-50 text-violet-700 hover:bg-violet-100 dark:bg-transparent dark:text-violet-300 dark:hover:bg-violet-400/10"
        }`}
      >
        {chosen ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Megaphone className="h-3.5 w-3.5" aria-hidden />}
        {chosen ? "You called for this room" : "Make it here"}
      </button>
      <div className="mt-1.5 text-center text-[10px] tabular-nums text-gray-500">
        {venue.votes.toLocaleString()} calling for this venue
      </div>
    </div>
  );
}

export function VenuesSection({ data, venues, chosenVenueId, onVoteVenue }: VenuesSectionProps) {
  const leadingId = useMemo(
    () => venues.reduce((top, v) => (v.votes > top.votes ? v : top), venues[0])?.id,
    [venues]
  );

  return (
    <SectionShell
      id="venues"
      kicker="Podcasts in consideration"
      title="Where Should This Happen?"
      subtitle={`The nomination travels with ${data.speakerA.shortName} and ${data.speakerB.shortName} — vote for the room. One call each; you can move it anytime.`}
    >
      {/* Grid, not a scroller — 3-up on desktop so 4 venues + the suggest card
          wrap into two rows. */}
      <div className="grid gap-4 pt-3 sm:grid-cols-2 lg:grid-cols-3">
        {venues.map((v) => (
          <VenueCard
            key={v.id}
            venue={v}
            leading={v.id === leadingId}
            chosen={v.id === chosenVenueId}
            onVote={() => onVoteVenue(v.id)}
          />
        ))}
        <div className="flex min-h-[180px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 p-6 text-center dark:border-dld-white/10 dark:bg-dld-white/[0.02]">
          <div className="flex aspect-square w-16 items-center justify-center rounded-lg border-2 border-dashed border-gray-300 text-gray-500 dark:border-dld-white/20 dark:text-gray-600">
            <Plus className="h-5 w-5" aria-hidden />
          </div>
          <div className="mt-3 text-sm font-semibold text-gray-600 dark:text-gray-500">Suggest a podcast</div>
        </div>
      </div>
    </SectionShell>
  );
}
