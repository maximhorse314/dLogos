"use client";

import React from "react";
import { toast } from "sonner";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { initialsOf } from "./initials";
import type { StudioState } from "./useStudio";

interface GtmPlanProps {
  studio: StudioState;
  guestName: string;
}

/**
 * The run-up. Appears only once a request is actually moving (see
 * showsGtmPlan): on a new request there is nothing to promote, and after the
 * episode has aired the run-up is over, so showing it in either state would be
 * a plan for a moment that is not happening.
 *
 * Two halves, because reach before a recording comes from two different places:
 * people who will tell others, and things the show itself puts out while the
 * nomination is still live and votable.
 */
export function GtmPlan({ studio, guestName }: GtmPlanProps) {
  const { gtmCatalysts, gtmTimeline } = studio.data;

  return (
    <section data-gtm-plan className="rounded-xl border border-gray-200 p-5 dark:border-white/10">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
          Go-to-market plan
        </h4>
        <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
        {guestName} is moving, and the nomination is still open. Everything here builds reach before the
        recording, while people can still vote and add questions to it.
      </p>

      <section className="mt-5">
        <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
          Who to tell first
        </div>
        <ul className="mt-2.5 divide-y divide-gray-100 dark:divide-white/5">
          {gtmCatalysts.map((c) => (
            <li key={c.id} data-gtm-catalyst={c.id} className="flex items-start gap-3 py-2.5">
              <HexagonVoterAvatar src={null} alt={c.name} initials={initialsOf(c.name)} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-medium text-gray-900 dark:text-white">{c.name}</span>
                  <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                </div>
                <div className="text-[11px] text-gray-400 dark:text-gray-500">{c.role}</div>
                <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{c.why}</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="flex-shrink-0"
                data-gtm-catalyst-cta={c.id}
                onClick={() =>
                  toast.success(`Draft ready for ${c.name}`, {
                    description: "Prototype: the message composer opens here in the real studio.",
                  })
                }
              >
                Reach out
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-5">
        <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
          What to put out, and when
        </div>
        <ol className="mt-2.5 space-y-2">
          {gtmTimeline.map((t) => (
            <li
              key={t.id}
              data-gtm-timeline={t.id}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border border-gray-100 px-3 py-2.5 dark:border-white/5"
            >
              <span className="font-mono w-20 flex-shrink-0 text-[11px] uppercase tracking-[0.14em] text-[#947845] dark:text-[#FFCC5F]">
                {t.when}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm text-gray-800 dark:text-gray-100">{t.asset}</div>
                <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t.detail}</div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <p className="mt-4 text-[11px] text-gray-400 dark:text-gray-500">
        Illustrative. The names are invented, and the dates are a shape rather than a booked calendar.
      </p>
    </section>
  );
}
