"use client";

import React, { useState } from "react";
import { MapPin, Quote, Radio } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { GatheringAttendee, GatheringData } from "./types";
import { SectionShell } from "./SectionShell";

interface AttendeesSectionProps {
  data: GatheringData;
  seatsClaimed: number;
  livestreamCount: number;
}

function AttendeeRow({ attendee }: { attendee: GatheringAttendee }) {
  return (
    <div className="group flex items-start gap-4 border-b border-gray-100 py-5 last:border-0 dark:border-gray-800">
      <HexagonVoterAvatar
        src={attendee.avatar ?? null}
        alt={attendee.name}
        initials={attendee.initials}
        size="sm"
        variant={attendee.seat ? "gold" : "teal"}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-author text-sm font-semibold text-gray-900 dark:text-white">
            {attendee.name}
          </span>
          <span className="text-xs text-gray-500">{attendee.handle}</span>
          {attendee.seat && (
            <span className="inline-flex items-center rounded-full bg-dld-gold2/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-dld-gold2">
              Seat #{attendee.seat}
            </span>
          )}
          {attendee.livestream && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
              <Radio className="h-2.5 w-2.5" aria-hidden />
              Livestream
            </span>
          )}
          {attendee.from && (
            <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-600 ring-1 ring-gray-400/20 dark:bg-dld-white/10 dark:text-gray-300">
              <MapPin className="h-2.5 w-2.5" aria-hidden />
              {attendee.from}
            </span>
          )}
          <span className="text-xs text-gray-400 dark:text-gray-600">· {attendee.whenLabel}</span>
        </div>
        {attendee.comment && (
          <div className="font-dm-sans mt-1.5 flex items-start gap-1.5 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
            <Quote className="mt-0.5 h-3 w-3 flex-shrink-0 text-gray-400 dark:text-gray-700" aria-hidden />
            <span>{attendee.comment}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function AttendeesSection({ data, seatsClaimed, livestreamCount }: AttendeesSectionProps) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? data.attendees : data.attendees.slice(0, 5);

  return (
    <SectionShell
      id="attendees"
      kicker="The room"
      title="Who's Coming"
      subtitle={`${seatsClaimed} in the garden · ${livestreamCount.toLocaleString()} on the livestream, from 40 countries`}
    >
      <div className="space-y-1">
        {visible.map((a) => (
          <AttendeeRow key={a.id} attendee={a} />
        ))}
      </div>
      {!expanded && data.attendees.length > 5 && (
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="rounded-full border border-gray-200 bg-gray-100 px-5 py-2 text-sm font-medium text-gray-700 transition hover:border-dld-violet/40 dark:border-dld-white/10 dark:bg-dld-white/[0.06] dark:text-gray-300 dark:backdrop-blur-sm"
          >
            Show more attendees
          </button>
        </div>
      )}
    </SectionShell>
  );
}
