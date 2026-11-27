"use client";

import React, { useState } from "react";
import { GraduationCap, Zap } from "lucide-react";
import { toast } from "sonner";

const TIERS = [
  { usd: 40, label: "1 student seat" },
  { usd: 120, label: "3 student seats" },
  { usd: 400, label: "A school's front row" },
] as const;

/**
 * The gathering's boost-card equivalent: capital goes to putting students in
 * the room instead of promotion. 30 of the 150 seats are held for them.
 */
export function SponsorCard() {
  const [sponsored, setSponsored] = useState(22);

  const sponsor = (usd: number, label: string) => {
    setSponsored((n) => n + (usd === 40 ? 1 : usd === 120 ? 3 : 10));
    toast.message(`$${usd} sponsorship isn't wired in this prototype`, {
      description: `On the real page this covers ${label.toLowerCase()} via Stripe.`,
      position: "bottom-right",
      duration: 3500,
    });
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:shadow-none dark:backdrop-blur-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-gray-600 dark:text-gray-400">Sponsor a student&apos;s seat</p>
        <GraduationCap className="h-4 w-4 flex-shrink-0 text-dld-gold2" aria-hidden />
      </div>
      <p className="font-dm-sans mt-1.5 text-xs leading-snug text-gray-600 dark:text-gray-400">
        30 of the 150 seats are held for students and young organizers.{" "}
        <span className="font-semibold text-gray-900 dark:text-white">{sponsored}</span> already covered.
      </p>
      <div className="mt-4 space-y-2">
        {TIERS.map((tier) => (
          <button
            key={tier.usd}
            type="button"
            onClick={() => sponsor(tier.usd, tier.label)}
            className="flex w-full items-center justify-between rounded-lg border border-dld-gold2/40 bg-dld-gold2/[0.06] px-3.5 py-2.5 text-sm transition hover:bg-dld-gold2/[0.12]"
          >
            <span className="font-dm-sans text-gray-700 dark:text-gray-200">{tier.label}</span>
            <span className="flex items-center gap-1 font-semibold text-dld-gold2">
              <Zap className="h-3.5 w-3.5" fill="currentColor" aria-hidden />${tier.usd}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
