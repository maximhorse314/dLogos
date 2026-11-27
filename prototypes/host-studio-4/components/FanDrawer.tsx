"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { initialsOf } from "./initials";
import { SidePanel } from "./SidePanel";
import { fanScore, formatCount, formatUsd } from "./studioLogic";
import type { MoneyDetail } from "./types";
import type { StudioState } from "./useStudio";

interface FanDrawerProps {
  studio: StudioState;
}

/**
 * A money box that opens onto the rows behind it. The total is the headline;
 * the caret answers "which nomination, and when", which is the first thing a
 * host asks when they see a number next to someone's name.
 *
 * The rows sum to the total exactly (enforced in data.ts and machine-checked),
 * so opening the caret can never contradict the figure above it.
 */
function MoneyBox({
  id,
  label,
  cents,
  note,
  details,
}: {
  id: string;
  label: string;
  cents: number;
  note: string;
  details: MoneyDetail[];
}) {
  const [open, setOpen] = useState(false);
  const hasRows = details.length > 0;

  return (
    <div
      data-money-box={id}
      data-money-open={open ? "true" : "false"}
      className="rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900"
    >
      <button
        type="button"
        aria-expanded={open}
        disabled={!hasRows}
        data-money-caret={id}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start gap-2 text-left disabled:cursor-default"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
            {label}
          </span>
          <span className="font-author mt-1.5 block text-[24px] font-semibold tabular-nums text-gray-900 dark:text-white">
            {formatUsd(cents)}
          </span>
        </span>
        {hasRows &&
          (open ? (
            <ChevronUp className="mt-1 h-4 w-4 flex-shrink-0 text-gray-400" />
          ) : (
            <ChevronDown className="mt-1 h-4 w-4 flex-shrink-0 text-gray-400" />
          ))}
      </button>

      <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">{note}</p>

      {open && hasRows && (
        <ul data-money-rows={id} className="mt-3 divide-y divide-gray-100 border-t border-gray-100 dark:divide-white/5 dark:border-white/5">
          {details.map((d) => (
            <li key={d.id} className="flex items-baseline gap-2 py-2">
              <span className="font-mono w-14 flex-shrink-0 text-[11px] text-gray-400 dark:text-gray-500">
                {d.dateLabel}
              </span>
              <span className="min-w-0 flex-1 truncate text-xs text-gray-700 dark:text-gray-200">
                {d.nomination}
              </span>
              <span className="text-xs font-semibold tabular-nums text-gray-900 dark:text-white">
                {formatUsd(d.amountCents)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The fan side panel. Same shell as the guest panel (SidePanel), because a fan
 * row and a guest row are the same move: expand the row you clicked without
 * leaving the board behind it.
 */
export function FanDrawer({ studio }: FanDrawerProps) {
  const fan = studio.fans.find((f) => f.id === studio.openFanId) ?? null;
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // A different fan means different records; never carry an open preview over,
  // and start the new one at the top.
  useEffect(() => {
    setOpenEvent(null);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [studio.openFanId]);

  if (!fan) return null;

  return (
    <SidePanel
      name="fan-panel"
      id={fan.id}
      label={fan.name}
      kicker="Fan"
      scrollRef={scrollRef}
      onClose={() => studio.openFan(null)}
    >
          <div className="flex items-center gap-4">
            <HexagonVoterAvatar src={fan.imageUrl} alt={fan.name} initials={initialsOf(fan.name)} size="lg" />
            <div className="min-w-0">
              <div className="font-author text-lg font-semibold text-gray-900 dark:text-white">{fan.name}</div>
              <div className="text-sm text-gray-500 dark:text-gray-400">
                {fan.handle && <span className="font-mono">{fan.handle} · </span>}
                Fan since {fan.firstSeen}
              </div>
              <div className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                Contribution score{" "}
                <span className="font-semibold tabular-nums text-gray-600 dark:text-gray-300">
                  {formatCount(Math.round(fanScore(fan)))}
                </span>
              </div>
            </div>
          </div>

          <section>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
              <span className="font-mono min-w-0 flex-1 truncate text-sm text-gray-800 dark:text-gray-100">
                {fan.email}
              </span>
              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                shared with consent
              </span>
              <Button
                variant="secondary"
                size="sm"
                data-copy-email
                onClick={() => void copyText(fan.email, "Email copied")}
              >
                Copy
              </Button>
            </div>
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <MoneyBox
              id="boosted"
              label="Boosted (charged)"
              cents={fan.boostsCents}
              note="Already charged to help the campaign reach more people."
              details={fan.boostDetails}
            />
            <MoneyBox
              id="pledged"
              label="Pledged (if it happens)"
              cents={fan.pledgesCents}
              note="Pledged. Charged only if the episode happens."
              details={fan.pledgeDetails}
            />
          </section>

          <section>
            <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">Activity</h4>
            {fan.timeline.length === 0 ? (
              <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">No individual activity on this row.</p>
            ) : (
              <ol className="mt-3">
                {fan.timeline.map((e, i) => {
                  const key = `${fan.id}-${i}`;
                  const isOpen = openEvent === key;
                  return (
                    <li key={key} data-fan-event={key} className="relative flex gap-4 pb-5 last:pb-0">
                      {i < fan.timeline.length - 1 && (
                        <span
                          aria-hidden
                          className="absolute left-[5px] top-3 h-full w-px bg-gray-200 dark:bg-white/10"
                        />
                      )}
                      <span className="relative z-10 mt-1.5 block h-[11px] w-[11px] flex-shrink-0 rounded-full bg-gradient-to-br from-[#FFCC5F] to-[#947845]" />
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-[11px] uppercase tracking-wide text-gray-400 dark:text-gray-500">
                          {e.dateLabel}
                        </div>
                        <div className="mt-0.5 text-sm leading-relaxed text-gray-700 dark:text-gray-200">
                          {e.text}
                        </div>

                        {e.ctaLabel && (
                          <>
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              data-fan-event-cta={key}
                              onClick={() => setOpenEvent(isOpen ? null : key)}
                              className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-dld-violet hover:underline"
                            >
                              {e.ctaLabel}
                              {isOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            </button>

                            {isOpen && (
                              <div
                                data-fan-event-preview={key}
                                className="mt-2 rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-white/10 dark:bg-white/[0.03]"
                              >
                                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
                                  Preview
                                </div>
                                <p className="mt-1 text-xs leading-relaxed text-gray-700 dark:text-gray-200">
                                  {e.ctaPreview}
                                </p>
                                <Button
                                  size="sm"
                                  className="mt-2.5"
                                  data-fan-event-confirm={key}
                                  onClick={() =>
                                    toast.success(`${e.ctaLabel}: ${fan.name}`, {
                                      description: "Prototype: nothing is sent.",
                                    })
                                  }
                                >
                                  {e.ctaLabel}
                                </Button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
    </SidePanel>
  );
}
