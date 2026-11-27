"use client";

import React, { useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { JourneyBand } from "./JourneyBand";
import { shareVariant } from "./studioLogic";
import { TeamCard } from "./TeamCard";
import type { ShareAsset, StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface GrowTabProps {
  studio: StudioState;
  /** Re-opens the founding-partner onboarding flow. */
  onReplayOnboarding: () => void;
  /** Lets a checklist step send the host to the tab that finishes it. */
  onNavigate?: (t: StudioTabId) => void;
}

const CARD = "rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900";
const BOOKING_URL = "https://cal.com/dlogos/onboarding";
const SHARE_KIT_ANCHOR = "grow-share-kit";
const WIDGET_ANCHOR = "grow-widget";

/**
 * What finishes each step, and where. A checklist that only ticks boxes leaves
 * the host to work out where the work happens; every open step names its own
 * next move instead. Steps either send you to a tab or to the section of this
 * widget that carries the thing.
 */
type StepAction =
  | { kind: "tab"; label: string; tab: StudioTabId }
  | { kind: "scroll"; label: string; anchor: string };

const STEP_ACTIONS: Record<string, StepAction> = {
  c1: { kind: "tab", label: "Open your pages", tab: "page" },
  c2: { kind: "tab", label: "Pick them now", tab: "pledges" },
  c3: { kind: "scroll", label: "Add it now", anchor: SHARE_KIT_ANCHOR },
  c4: { kind: "scroll", label: "Install the widget", anchor: WIDGET_ANCHOR },
  c5: { kind: "tab", label: "Open the report", tab: "pledges" },
};

export function GrowTab({ studio, onReplayOnboarding, onNavigate }: GrowTabProps) {
  const [openAsset, setOpenAsset] = useState<ShareAsset | null>(null);
  const [idea, setIdea] = useState("");
  const [variant, setVariant] = useState(-1);

  const openKit = (a: ShareAsset) => {
    setOpenAsset(a);
    setIdea("");
    setVariant(-1);
  };

  // scrollIntoView, not a scrollTo on window: the studio scrolls inside
  // AppShell's [data-app-shell-main], so a window scroll silently no-ops.
  const runStep = (action: StepAction) => {
    if (action.kind === "tab") {
      onNavigate?.(action.tab);
      return;
    }
    document.getElementById(action.anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const generated = openAsset
    ? variant >= 0
      ? shareVariant(openAsset, idea, variant)
      : null
    : null;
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
          {studio.checklist.map((c) => {
            const action = STEP_ACTIONS[c.id];
            return (
              <li key={c.id} className="flex items-start gap-3 py-3">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={c.done}
                  data-checklist-item={c.id}
                  onClick={() => studio.toggleChecklist(c.id)}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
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
                {/* A finished step needs no instruction, so the CTA is only
                    on the ones still open. */}
                {!c.done && action && (
                  <button
                    type="button"
                    data-checklist-cta={c.id}
                    onClick={() => runStep(action)}
                    className="mt-0.5 flex-shrink-0 whitespace-nowrap text-sm font-medium text-dld-violet hover:underline"
                  >
                    {action.label} →
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* 1b — Team */}
      <TeamCard studio={studio} />

      {/* 2 — Share kit */}
      <section id={SHARE_KIT_ANCHOR} className="space-y-4">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Share kit
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Ready-made copy for your bio, show notes and posts. Open one for more wordings of the same thing.
          </p>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          {studio.data.shareAssets.map((a) => (
            <div
              key={a.id}
              role="button"
              tabIndex={0}
              data-share-asset={a.id}
              onClick={() => openKit(a)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openKit(a);
                }
              }}
              className={`${CARD} cursor-pointer text-left transition-colors hover:border-dld-violet/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40`}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
                  {a.label}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  data-copy-asset={a.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    void copyText(a.body, `${a.label} copied`);
                  }}
                >
                  Copy
                </Button>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">
                {a.body}
              </p>
              <p className="mt-3 text-[11px] text-dld-violet">
                {a.variants.length} more wordings, or write your own angle
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 3 — Widget */}
      <section id={WIDGET_ANCHOR} className="space-y-4">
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

      {/* Share-kit detail: the same asset, said several ways */}
      <V3ResponsiveModal
        isOpen={!!openAsset}
        onClose={() => setOpenAsset(null)}
        title={openAsset?.label ?? ""}
        maxWidth="max-w-2xl"
      >
        {openAsset && (
          <div data-share-modal={openAsset.id} className="relative space-y-6 px-6 pb-8">
            <section>
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">
                Ways to say it
              </h4>
              <ul className="mt-3 space-y-2">
                {[openAsset.body, ...openAsset.variants].map((body, i) => (
                  <li
                    key={body}
                    data-share-example={i}
                    className="rounded-lg border border-gray-200 p-3.5 dark:border-white/10"
                  >
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">
                      {body}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-3"
                      data-share-example-copy={i}
                      onClick={() => void copyText(body, `${openAsset.label} copied`)}
                    >
                      Copy
                    </Button>
                  </li>
                ))}
              </ul>
            </section>

            <section className="border-t border-gray-100 pt-5 dark:border-white/5">
              <label
                className="block text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400"
                htmlFor="share-idea"
              >
                Optional: an angle of your own
              </label>
              <input
                id="share-idea"
                data-share-idea
                type="text"
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                placeholder="Mention that the Nortman recording is booked"
                className="mt-2 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
              />
              <Button
                variant="secondary"
                size="sm"
                className="mt-2"
                data-share-generate
                onClick={() => setVariant((v) => v + 1)}
              >
                <Sparkles className="mr-1.5 h-3.5 w-3.5" /> Generate with AI
              </Button>

              {generated && (
                <div className="mt-3">
                  <div
                    data-share-generated
                    className="whitespace-pre-wrap rounded-xl border border-gray-200 bg-gray-50 p-4 text-[13px] leading-relaxed text-gray-800 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-100"
                  >
                    {generated}
                  </div>
                  <Button
                    size="sm"
                    className="mt-3"
                    data-share-generated-copy
                    onClick={() => void copyText(generated, `${openAsset.label} copied`)}
                  >
                    Copy this one
                  </Button>
                </div>
              )}

              <p className="mt-3 text-[11px] text-gray-400 dark:text-gray-500">
                Simulated: your angle is spliced onto one of the wordings above, not generated by a model.
                Generate again for the next one.
              </p>
            </section>
          </div>
        )}
      </V3ResponsiveModal>
    </div>
  );
}
