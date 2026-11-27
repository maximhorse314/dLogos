"use client";

import React from "react";
import { CalendarPlus, Check, Radio, Ticket } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { toast } from "sonner";
import type { GatheringData } from "./types";
import { CountUpNumber } from "./CountUpNumber";

interface RsvpCardProps {
  data: GatheringData;
  seatsClaimed: number;
  hasSeat: boolean;
  onRequestSeat: () => void;
  livestreamCount: number;
  onLivestream: () => void;
  joinedLivestream: boolean;
}

/**
 * The event twin of the nomination vote card: seat scarcity instead of a vote
 * milestone. Gold seat bar, RSVP CTA, and the free livestream tier under it.
 */
export function RsvpCard({
  data,
  seatsClaimed,
  hasSeat,
  onRequestSeat,
  livestreamCount,
  onLivestream,
  joinedLivestream,
}: RsvpCardProps) {
  const seatsLeft = Math.max(0, data.capacity - seatsClaimed);
  const pct = Math.min(100, Math.round((seatsClaimed / data.capacity) * 100));

  const addToCalendar = () => {
    toast.message("Saved the date", {
      description: `${data.dateLabel}, ${data.timeLabel}. Calendar wiring comes with the real page.`,
      position: "bottom-right",
      duration: 3500,
    });
  };

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xl dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm">
      <div className="text-center">
        <CountUpNumber
          value={seatsClaimed}
          className="text-5xl font-black tabular-nums tracking-tight text-gray-900 dark:text-white"
        />
        <div className="font-dm-sans mt-1 text-xs uppercase tracking-[0.14em] text-gray-500">
          of {data.capacity} seats claimed
        </div>
      </div>

      <div className="mt-5">
        <div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-dld-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 transition-all duration-700"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="font-dm-sans mt-1.5 flex items-center justify-between text-xs text-gray-500">
          <span>
            {hasSeat ? (
              <>
                Seat{" "}
                <span className="font-semibold text-gray-900 dark:text-white">#{seatsClaimed}</span> is
                yours
              </>
            ) : (
              `${seatsLeft} seats left`
            )}
          </span>
          <span>{data.dateLabel.replace("Saturday, ", "Sat ")}</span>
        </div>
      </div>

      {hasSeat ? (
        <Button variant="secondary" size="lg" className="mt-5 w-full" onClick={addToCalendar}>
          <CalendarPlus className="h-4 w-4" aria-hidden />
          You&apos;re in · add to calendar
        </Button>
      ) : (
        <Button variant="primary" size="lg" className="mt-5 w-full" onClick={onRequestSeat}>
          <Ticket className="h-4 w-4" aria-hidden />
          Request a seat
        </Button>
      )}

      {/* Livestream tier — free, unlimited, global */}
      <button
        type="button"
        onClick={onLivestream}
        disabled={joinedLivestream}
        className={`mt-3 flex w-full items-center justify-center gap-2 rounded-lg border py-2.5 text-sm font-medium transition-all ${
          joinedLivestream
            ? "border-emerald-500/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
            : "border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-dld-white/10 dark:text-gray-200 dark:hover:bg-dld-white/[0.05]"
        }`}
      >
        {joinedLivestream ? <Check className="h-4 w-4" aria-hidden /> : <Radio className="h-4 w-4" aria-hidden />}
        {joinedLivestream
          ? "On the livestream list"
          : `Join ${livestreamCount.toLocaleString()} on the livestream`}
      </button>

      <div className="mt-4 flex items-center justify-center gap-3">
        <div className="flex -space-x-2">
          {data.attendees.slice(0, 5).map((a) => (
            <HexagonVoterAvatar
              key={a.id}
              src={a.avatar ?? null}
              alt={a.name}
              initials={a.initials}
              size="sm"
              className="ring-2 ring-white dark:ring-[#090909]"
            />
          ))}
        </div>
        <p className="font-dm-sans text-xs text-gray-500">
          Free to attend · seats by request
        </p>
      </div>
    </div>
  );
}
