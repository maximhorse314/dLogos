"use client";

import React from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { JourneyBand } from "./JourneyBand";
import { TeamCard } from "./TeamCard";
import type { StudioState } from "./useStudio";

interface GrowTabProps {
  studio: StudioState;
  /** Re-opens the founding-partner onboarding flow. */
  onReplayOnboarding: () => void;
}

const CARD = "rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900";
const BOOKING_URL = "https://cal.com/dlogos/onboarding";

export function GrowTab({ studio, onReplayOnboarding }: GrowTabProps) {
  const done = studio.checklist.filter((c) => c.done).length;
  const total = studio.checklist.length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);

  const { slug } = studio.data.podcast;
  const assistantPrompt = [
    `Add the dLogos vote widget to my website for the podcast "${studio.data.podcast.name}".`,
    `Insert this snippet immediately before the closing </body> tag, on every page:`,
    studio.data.widgetSnippet,
    `The data-podcast value (${slug}) identifies my show. Don't change it.`,
  ].join("\n");

  return (
    <div className="space-y-10">
      <div>
        <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
          Grow your show
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          The handful of things that actually move guest demand.
        </p>
      </div>

      {/* 0 — The journey this is all part of */}
      <JourneyBand studio={studio} />

      {/* 1 — Checklist */}
      <section className={CARD}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">Getting started</h3>
          <span data-checklist-progress className="text-sm tabular-nums text-gray-500 dark:text-gray-400">
            {done} of {total} done
          </span>
        </div>

        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
          <div
            data-checklist-bar
            className="h-full rounded-full bg-gradient-to-r from-[#947845] via-[#FFCC5F] to-[#E0C995] transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>

        <ul className="mt-5 divide-y divide-gray-100 dark:divide-white/5">
          {studio.checklist.map((c) => (
            <li key={c.id} className="py-3">
              <button
                type="button"
                role="checkbox"
                aria-checked={c.done}
                data-checklist-item={c.id}
                onClick={() => studio.toggleChecklist(c.id)}
                className="flex w-full items-start gap-3 text-left"
              >
                <span
                  className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border transition-colors ${
                    c.done
                      ? "border-dld-violet bg-dld-violet text-white"
                      : "border-gray-300 dark:border-gray-600"
                  }`}
                >
                  {c.done && <Check className="h-3 w-3" />}
                </span>
                {/* Dimmed, never struck through: strikethrough reads as
                    "deleted", not "done". */}
                <span className={`min-w-0 flex-1 ${c.done ? "opacity-50" : ""}`}>
                  <span className="block text-sm font-medium text-gray-900 dark:text-white">{c.label}</span>
                  <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">{c.detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* 1b — Team */}
      <TeamCard studio={studio} />

      {/* 2 — Share kit */}
      <section className="space-y-4">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Share kit
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Ready-made copy for your bio, show notes and posts. The fastest way to activate your audience.
          </p>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          {studio.data.shareAssets.map((a) => (
            <div key={a.id} className={CARD}>
              <div className="flex items-start justify-between gap-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
                  {a.label}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  data-copy-asset={a.id}
                  onClick={() => void copyText(a.body, `${a.label} copied`)}
                >
                  Copy
                </Button>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">
                {a.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 3 — Widget */}
      <section className="space-y-4">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Vote widget
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Paste before <code className="font-mono text-xs">&lt;/body&gt;</code> on your site. Fans vote without
            leaving your page.
          </p>
        </div>

        <div className={CARD}>
          <pre className="font-mono overflow-x-auto rounded-lg bg-gray-950 p-4 text-xs text-gray-100">
            <code>{studio.data.widgetSnippet}</code>
          </pre>
          <Button
            size="sm"
            className="mt-3"
            data-copy-snippet
            onClick={() => void copyText(studio.data.widgetSnippet, "Snippet copied")}
          >
            Copy snippet
          </Button>
        </div>

        <div className={CARD}>
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
            Or paste this prompt into your AI assistant
          </span>
          <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">
            {assistantPrompt}
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            data-copy-prompt
            onClick={() => void copyText(assistantPrompt, "Prompt copied")}
          >
            Copy prompt
          </Button>
        </div>
      </section>

      {/* 4 — Work with us */}
      <section className={CARD}>
        <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">
          Book time with the dLogos team
        </h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          We work hands-on with a small set of medium-growth shows at a time.
        </p>
        <Button size="sm" className="mt-4" asChild>
          <a href={BOOKING_URL} target="_blank" rel="noopener noreferrer" data-booking-link>
            Book onboarding call ↗
          </a>
        </Button>
      </section>

      <div className="pt-2 text-center">
        <button
          type="button"
          data-replay-onboarding
          onClick={onReplayOnboarding}
          className="text-sm text-gray-500 underline-offset-4 transition-colors hover:text-gray-900 hover:underline dark:hover:text-white"
        >
          Replay onboarding
        </button>
      </div>
    </div>
  );
}
