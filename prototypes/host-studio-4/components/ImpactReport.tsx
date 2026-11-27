"use client";

import React from "react";
import { Copy, Handshake, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { formatCount, formatUsd, releasesByCause, totalReleased } from "./studioLogic";
import type { StudioState } from "./useStudio";

interface ImpactReportProps {
  studio: StudioState;
}

/**
 * The report a host can put in front of a sponsor without editing it.
 *
 * Per-cause figures and the timeline are two views of ONE array (see
 * releasesByCause), so the cards cannot claim a total the moments do not
 * contain. Every number quoted in the copy blocks appears elsewhere on this
 * page, which is what makes handing them over safe.
 */
export function ImpactReport({ studio }: ImpactReportProps) {
  const { pledges, impactMoments, impactCards, causes, podcast } = studio.data;

  const released = releasesByCause(impactMoments);
  const releasedTotal = totalReleased(impactMoments);
  const causeName = (id: string) => causes.find((c) => c.id === id)?.name ?? "A cause";
  const year = new Date().getFullYear();

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">Impact report</span>
          <h3 className="font-author hs4-h-sec mt-2 text-gray-900 dark:text-white">
            One step from your impact report
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Shareable as it stands. Nothing in it needs a caveat.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            data-impact-send
            onClick={() =>
              toast.success(`Report queued for ${formatCount(studio.data.totalFans)} fans`, {
                description: "Prototype: nothing is sent. The real studio schedules it with your next email.",
              })
            }
          >
            <Send className="mr-1.5 h-3.5 w-3.5" /> Send to your fans
          </Button>
          <Button
            variant="secondary"
            size="sm"
            data-impact-sponsor
            onClick={() =>
              toast.success("Sponsor search opened", {
                description: "Prototype: we match this report to brands in the dLogos network and copy you in.",
              })
            }
          >
            <Handshake className="mr-1.5 h-3.5 w-3.5" /> Seek a sponsor for this report
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900">
        {/* Cover */}
        <div className="border-b border-gray-100 px-6 py-7 dark:border-white/5">
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
            {podcast.name} · {year}
          </div>
          <h4 className="font-author mt-3 max-w-2xl text-[26px] font-semibold leading-tight tracking-[-0.02em] text-gray-900 dark:text-white">
            An audience of {formatCount(studio.data.totalFans)} chose the guests, and paid for the consequences.
          </h4>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {[
              { label: "Pledged by fans", value: formatUsd(pledges.committedCents), note: "Charged only if the episode happens." },
              { label: "Distributed to causes", value: formatUsd(pledges.releasedCents), note: "After the 5% platform fee." },
              { label: "Backers", value: formatCount(pledges.backers), note: "One listener in thirty-four." },
            ].map((s) => (
              <div key={s.label}>
                <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                  {s.label}
                </div>
                <div className="font-author mt-1.5 text-[28px] font-semibold leading-none tabular-nums text-gray-900 dark:text-white">
                  {s.value}
                </div>
                <div className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">{s.note}</div>
              </div>
            ))}
          </div>
        </div>

        {/* The year */}
        <div className="border-b border-gray-100 px-6 py-6 dark:border-white/5">
          <h5 className="font-author text-base font-semibold text-gray-900 dark:text-white">The year so far</h5>
          <ol className="mt-4">
            {impactMoments.map((m, i) => (
              <li key={m.id} data-impact-moment={m.id} className="relative flex gap-4 pb-5 last:pb-0">
                {i < impactMoments.length - 1 && (
                  <span aria-hidden className="absolute left-[5px] top-3 h-full w-px bg-gray-200 dark:bg-white/10" />
                )}
                <span className="relative z-10 mt-1.5 block h-[11px] w-[11px] flex-shrink-0 rounded-full bg-gradient-to-br from-[#FFCC5F] to-[#947845]" />
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[11px] uppercase tracking-wide text-gray-400 dark:text-gray-500">
                    {m.dateLabel}
                  </div>
                  <div className="font-author mt-0.5 font-semibold text-gray-900 dark:text-white">{m.title}</div>
                  <p className="mt-1 text-sm leading-relaxed text-gray-600 dark:text-gray-300">{m.detail}</p>
                  {m.releases.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {m.releases.map((r) => (
                        <li
                          key={r.causeId}
                          data-impact-moment-release={r.causeId}
                          className="font-mono rounded-full bg-[#947845]/10 px-2.5 py-1 text-[11px] tabular-nums text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]"
                        >
                          {formatUsd(r.cents)} to {causeName(r.causeId)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>

        {/* Where it went */}
        <div className="px-6 py-6">
          <h5 className="font-author text-base font-semibold text-gray-900 dark:text-white">Where it went</h5>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Distributed to the causes selected at the time of each episode.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {released.map((r) => (
              <div
                key={r.causeId}
                data-impact={r.causeId}
                className="rounded-xl border border-gray-200 p-4 dark:border-white/10"
              >
                <div className="font-author font-semibold text-gray-900 dark:text-white">{causeName(r.causeId)}</div>
                <div className="font-author mt-2 text-[24px] font-semibold tabular-nums text-gray-900 dark:text-white">
                  {formatUsd(r.cents)}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400">distributed to date</div>
              </div>
            ))}
          </div>
          <p data-impact-total className="mt-3 text-xs text-gray-500 dark:text-gray-400">
            Adds up to <span className="font-semibold tabular-nums">{formatUsd(releasedTotal)}</span>, which is
            every dollar distributed so far.
          </p>
        </div>
      </div>

      {/* Cards fans can post */}
      <div>
        <h5 className="font-author text-base font-semibold text-gray-900 dark:text-white">Cards to hand out</h5>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Written to be posted without edits. Every figure in them is on this page.
        </p>
        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          {impactCards.map((c) => (
            <div
              key={c.id}
              data-impact-card={c.id}
              className="flex flex-col rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900"
            >
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
                {c.label}
              </div>
              <p className="mt-2 flex-1 text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">{c.body}</p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3"
                data-impact-card-copy={c.id}
                onClick={() => void copyText(c.body, "Card copied", "Paste it anywhere. Nothing needs editing.")}
              >
                <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy
              </Button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
