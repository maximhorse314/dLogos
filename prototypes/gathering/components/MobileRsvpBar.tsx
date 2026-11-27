"use client";

import React from "react";
import { CalendarPlus, Ticket } from "lucide-react";
import type { GatheringData } from "./types";

interface MobileRsvpBarProps {
  data: GatheringData;
  seatsClaimed: number;
  hasSeat: boolean;
  onRequestSeat: () => void;
  onCalendar: () => void;
}

export function MobileRsvpBar({ data, seatsClaimed, hasSeat, onRequestSeat, onCalendar }: MobileRsvpBarProps) {
  const seatsLeft = Math.max(0, data.capacity - seatsClaimed);

  // Sits directly above the fixed-bottom SectionNav (~44px tall) on mobile,
  // mirroring the conversation prototype's stacked bars.
  return (
    <div className="fixed inset-x-0 bottom-[calc(2.75rem+env(safe-area-inset-bottom))] z-30 flex gap-2 border-t border-gray-200 bg-white px-3 py-3 dark:border-dld-white/10 dark:bg-[#090909] sm:hidden">
      {hasSeat ? (
        <button
          type="button"
          onClick={onCalendar}
          className="font-author flex flex-1 items-center justify-center gap-2 rounded-lg bg-dld-black py-3 text-sm font-bold text-dld-gold2 ring-2 ring-dld-gold3"
        >
          <CalendarPlus className="h-4 w-4" aria-hidden />
          Seat #{seatsClaimed} · add to calendar
        </button>
      ) : (
        <button
          type="button"
          onClick={onRequestSeat}
          className="gradient-btn font-author relative flex flex-1 items-center justify-center gap-2 overflow-hidden rounded-lg bg-dld-violet py-3 text-sm font-bold text-white active:scale-95"
        >
          <Ticket className="h-4 w-4" aria-hidden />
          Request a seat · {seatsLeft} left
        </button>
      )}
    </div>
  );
}
