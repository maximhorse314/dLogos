"use client";

import React from "react";
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";

const BOOKING_URL = "https://cal.com/dlogos/onboarding";

/**
 * The last thing on the page, deliberately.
 *
 * A host who has read the whole Overview and still has a question is exactly
 * the host worth talking to, so the offer sits where that lands rather than
 * competing with the numbers at the top.
 */
export function BookTimeCard() {
  return (
    <section data-book-time className="hs4-glass flex flex-wrap items-center gap-5 p-6">
      <span
        aria-hidden
        className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-[14px] bg-[#FFCC5F]/25 text-[#8a6113] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]"
      >
        <CalendarClock className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1 basis-[min(100%,320px)]">
        <h3 className="font-author hs4-h-card text-gray-900 dark:text-white">
          Book time with the dLogos team
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
          We work hands-on with a small set of shows at a time. Bring a guest you want, or a question about
          any of the numbers above.
        </p>
      </div>
      <Button size="sm" className="flex-shrink-0" asChild>
        <a href={BOOKING_URL} target="_blank" rel="noopener noreferrer" data-booking-link>
          Book a call ↗
        </a>
      </Button>
    </section>
  );
}
