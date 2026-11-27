"use client";

import React, { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { PodcastGradientBorder } from "@/components/v3";
import { imageUrlOr } from "@/lib/images/renderable";
import { copyText } from "./copyText";
import { searchBeneficiaries } from "./studioLogic";
import { TeamCard } from "./TeamCard";
import { MAX_CAUSES } from "./useStudio";
import type { StudioState } from "./useStudio";

interface OnboardingWizardProps {
  studio: StudioState;
  /** Enter the studio — same destination for "finish" and "skip". */
  onFinish: () => void;
}

const STEPS = ["Welcome", "Your page", "Your causes", "Your team", "Activation kit"] as const;

/**
 * Three claims, nothing else: the frame, the mechanism, the depth. Written to
 * docs/german-copy.md — mechanism over mood, present tense, second person, no
 * hype adjectives or filler adverbs. Line 02 is the one sanctioned
 * enumeration, so it names the three fan actions with concrete verbs.
 */
const WELCOME_BULLETS = [
  "Your fans become co-creators of the show.",
  "They vote on guests, suggest topics and questions, and pledge to causes you choose.",
  "You know your superfans by name, and reach them.",
];

/** Staged unfold: chip → headline → identity → bullets → footer. */
const STAGE_DELAYS = { chip: 0.05, headline: 0.22, identity: 0.46, bullets: 0.68, bulletStep: 0.18, footer: 1.35 };
const STAGE_DURATION = 0.62;
/** Expo-out: leaves fast, lands soft — confident rather than bouncy. */
const STAGE_EASE = [0.16, 1, 0.3, 1] as const;
const BOOKING_URL = "https://cal.com/dlogos/onboarding";
const COHORT_SIZE = 15;

/**
 * First-run flow for a founding partner. A full-screen takeover *inside* the
 * studio page rather than a separate route, so it drives the same useStudio
 * instance: causes picked here are already selected under Pledges & causes,
 * and a teammate invited here is already on the roster in Grow.
 *
 * Every step is skippable. The register is partnership, not badge-selling.
 */
export function OnboardingWizard({ studio, onFinish }: OnboardingWizardProps) {
  const [step, setStep] = useState(0);
  const [suggesting, setSuggesting] = useState(false);
  const [causeQuery, setCauseQuery] = useState("");
  const { podcast } = studio.data;
  const reduce = useReducedMotion();

  // Anything already on the list is dropped from the results rather than
  // greyed out: an organisation you cannot pick is not a result.
  const directoryHits = searchBeneficiaries(
    studio.data.beneficiaryDirectory,
    causeQuery,
    studio.causes.map((c) => c.name)
  );

  /**
   * Motion props for one staged element. PURE PRESENTATION — nothing here
   * gates state or completion, so a throttled rAF (background tab) can delay
   * the look but never the flow (team gotcha g50). Under
   * prefers-reduced-motion every element simply starts in its final state.
   */
  const stage = (delay: number, blur = false) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 18, ...(blur ? { filter: "blur(10px)" } : {}) },
          animate: { opacity: 1, y: 0, ...(blur ? { filter: "blur(0px)" } : {}) },
          transition: { duration: STAGE_DURATION, ease: STAGE_EASE, delay },
        };

  // "Welcome to dLogos, Rich." — derived, never hardcoded.
  const firstName = podcast.hostName.trim().split(/\s+/)[0] ?? podcast.hostName;
  const publicUrl = `https://dlogos.xyz/podcasts/${podcast.slug}`;
  const isLast = step === STEPS.length - 1;

  // The studio behind this is a scroll container; lock the page while the
  // takeover is up so a wheel event doesn't move two things at once.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const heading = "font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white sm:text-[28px]";
  const sub = "mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-300";
  const card = "rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900";

  return (
    <div
      data-onboarding
      className="fixed inset-0 z-[90] flex flex-col overflow-y-auto bg-[#FAFAF8] dark:bg-[#0b0b0f]"
      role="dialog"
      aria-modal="true"
      aria-label="Founding partner onboarding"
    >
      {/* Rail */}
      <div className="sticky top-0 z-10 border-b border-gray-200 bg-[#FAFAF8]/90 backdrop-blur dark:border-white/10 dark:bg-[#0b0b0f]/90">
        <div className="mx-auto flex max-w-[860px] items-center gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {STEPS.map((label, i) => (
              <div key={label} className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span
                  data-onboarding-rail={i}
                  data-rail-state={i < step ? "done" : i === step ? "current" : "ahead"}
                  className={`h-1 rounded-full transition-colors ${
                    i <= step ? "bg-[#947845] dark:bg-[#FFCC5F]" : "bg-gray-200 dark:bg-white/10"
                  }`}
                />
                <span
                  className={`hidden truncate text-[10px] uppercase tracking-[0.14em] sm:block ${
                    i === step ? "text-gray-700 dark:text-gray-200" : "text-gray-400 dark:text-gray-600"
                  }`}
                >
                  {label}
                </span>
              </div>
            ))}
          </div>
          <button
            type="button"
            data-onboarding-skip
            onClick={onFinish}
            className="flex flex-shrink-0 items-center gap-1 text-xs text-gray-500 transition-colors hover:text-gray-900 dark:hover:text-white"
          >
            Skip for now <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="mx-auto flex w-full max-w-[860px] flex-1 flex-col px-4 py-8 sm:px-6 sm:py-12">
        {step === 0 && (
          /* Title card: vertically composed and deliberately sparse. The other
             steps are top-aligned; this one centres on purpose. */
          <div
            data-onboarding-step="welcome"
            className="flex flex-1 flex-col justify-center py-4"
          >
            <motion.div {...stage(STAGE_DELAYS.chip)} className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- prototype: local static asset. */}
              <img src="/dLogos_logo.svg" alt="dLogos" data-welcome-logo className="h-7 w-7" />
              {/* Filled gold reads as a credential rather than a label, and the
                  dark ink on gold holds contrast on paper AND on near-black,
                  so it needs no per-theme variant. */}
              <span
                data-welcome-chip
                className="font-mono inline-block rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-dld-black shadow-sm"
              >
                Founding partner
              </span>
            </motion.div>

            <motion.h2
              data-welcome-headline
              {...stage(STAGE_DELAYS.headline, true)}
              className="font-author mt-7 font-semibold tracking-[-0.025em] text-gray-900 dark:text-white"
              style={{ fontSize: "clamp(2.75rem, 6vw, 5.5rem)", lineHeight: 0.95 }}
            >
              Welcome to dLogos, {firstName}.
            </motion.h2>

            <motion.div {...stage(STAGE_DELAYS.identity)} className="mt-10">
              <div className="flex items-center gap-3">
                <PodcastGradientBorder>
                  {/* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the resolved URL verbatim. */}
                  <img
                    src={imageUrlOr(podcast.imageUrl ?? undefined, "")}
                    alt={podcast.name}
                    data-welcome-artwork
                    className="h-10 w-10 rounded-[8px] object-cover"
                  />
                </PodcastGradientBorder>
                <div className="min-w-0">
                  <div className="font-author text-sm font-semibold text-gray-900 dark:text-white">
                    {podcast.name}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">{podcast.tagline}</div>
                </div>
              </div>
            </motion.div>

            <ol className="mt-12 space-y-8">
              {WELCOME_BULLETS.map((text, i) => (
                <motion.li
                  key={text}
                  data-welcome-bullet={i}
                  {...stage(STAGE_DELAYS.bullets + i * STAGE_DELAYS.bulletStep)}
                  className="flex items-baseline gap-5 sm:gap-7"
                >
                  {/* The single accent device, used identically on all three. */}
                  <span
                    aria-hidden
                    className="font-mono w-8 flex-shrink-0 text-base tabular-nums tracking-[0.1em] text-[#947845] dark:text-[#FFCC5F] sm:text-lg"
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {/* text-wrap:balance evens the lines so the long enumeration
                      never drops a single orphan word onto its last line. */}
                  <span className="text-2xl leading-tight tracking-[-0.015em] text-gray-900 [text-wrap:balance] dark:text-white sm:text-3xl">
                    {text}
                  </span>
                </motion.li>
              ))}
            </ol>
          </div>
        )}

        {step === 1 && (
          <div data-onboarding-step="page">
            <h2 className={heading}>This is your page</h2>
            <p className={sub}>
              It already exists, and your listeners can already find it. Everything here is yours to change.
              We&rsquo;ve started you off with copy that fits the show.
            </p>

            <div className={`${card} mt-8`}>
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
                What fans see
              </div>
              <div className="mt-4 flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the resolved URL verbatim. */}
                <img
                  src={imageUrlOr(podcast.imageUrl ?? undefined, "")}
                  alt={podcast.name}
                  className="h-12 w-12 flex-shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                    {podcast.name}
                  </div>
                  <h3
                    data-onboarding-hero
                    className="font-author mt-1 text-lg font-semibold leading-snug tracking-[-0.02em] text-gray-900 dark:text-white"
                  >
                    {studio.heroTitle}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                    {studio.heroDescription}
                  </p>
                </div>
              </div>
              <div className="mt-5">
                <Button variant="secondary" size="sm" asChild>
                  <a href={publicUrl} target="_blank" rel="noopener noreferrer">
                    View public page ↗
                  </a>
                </Button>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div data-onboarding-step="causes">
            <h2 className={heading}>Where the money goes</h2>
            <p className={sub}>
              When an episode your fans backed actually happens, their pledges are distributed to the causes you
              pick here. Choose up to {MAX_CAUSES}. You can change them whenever you like.
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {studio.causes.map((c) => {
                const on = studio.selectedCauseIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    data-onboarding-cause={c.id}
                    onClick={() => studio.toggleCause(c.id)}
                    className={`rounded-xl border p-4 text-left transition-colors ${
                      on
                        ? "border-transparent bg-white ring-2 ring-dld-violet dark:bg-gray-900"
                        : "border-gray-200 bg-white hover:border-dld-violet/40 dark:border-white/10 dark:bg-gray-900"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-author font-semibold text-gray-900 dark:text-white">{c.name}</span>
                      {on && <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-dld-violet" />}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-gray-500 dark:text-gray-400">{c.mission}</p>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
              <span data-onboarding-cause-count className="tabular-nums">
                {studio.selectedCauseIds.length} of {MAX_CAUSES}
              </span>{" "}
              selected
            </p>

            {/* Six cards is a starting point, not the whole world. Search is
                the honest shape for the rest: a directory we can vouch for,
                and a separate path for a name we have never checked. */}
            <div className="relative mt-6 border-t border-gray-200 pt-5 dark:border-white/10">
              {!suggesting ? (
                <button
                  type="button"
                  data-suggest-beneficiary
                  onClick={() => setSuggesting(true)}
                  className="flex items-center gap-1.5 text-sm font-medium text-dld-violet hover:underline"
                >
                  <Plus className="h-4 w-4" /> Suggest a new beneficiary
                </button>
              ) : (
                <div>
                  <label
                    className="block text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400"
                    htmlFor="cause-search"
                  >
                    Search causes we already work with
                  </label>
                  <div className="relative mt-2">
                    <Search
                      aria-hidden
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                    />
                    <input
                      id="cause-search"
                      data-cause-search
                      type="search"
                      value={causeQuery}
                      onChange={(e) => setCauseQuery(e.target.value)}
                      placeholder="Clean water, veterans, libraries…"
                      className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
                    />
                  </div>

                  {directoryHits.length > 0 ? (
                    <ul data-cause-results className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                      {directoryHits.map((o) => (
                        <li key={o.id}>
                          <button
                            type="button"
                            data-cause-adopt={o.id}
                            onClick={() => {
                              if (studio.adoptBeneficiary(o)) {
                                setCauseQuery("");
                                setSuggesting(false);
                              }
                            }}
                            className="flex w-full items-start justify-between gap-3 rounded-lg border border-gray-200 p-3 text-left transition-colors hover:border-dld-violet/40 dark:border-white/10"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium text-gray-900 dark:text-white">
                                {o.name}
                              </span>
                              <span className="block text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                                {o.mission}
                              </span>
                            </span>
                            <span className="flex-shrink-0 text-sm font-medium text-dld-violet">Add</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div data-cause-no-match className="mt-3 rounded-lg border border-dashed border-gray-300 p-4 dark:border-white/15">
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        Nothing on our list matches that. Tell us the name and we will look at it.
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="mt-3"
                        data-cause-request
                        onClick={() => {
                          if (studio.requestBeneficiary(causeQuery)) {
                            setCauseQuery("");
                            setSuggesting(false);
                          }
                        }}
                      >
                        Request it
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <div data-onboarding-step="team">
            <h2 className={heading}>Bring your team in</h2>
            <p className={sub}>
              Most of this work isn&rsquo;t done by the host. Your producer will live in here: booking guests,
              reading what fans are asking, sending the outreach. Give them their own login.
            </p>
            <div className={`${card} mt-8`}>
              <TeamCard studio={studio} bare />
            </div>
          </div>
        )}

        {step === 4 && (
          <div data-onboarding-step="kit">
            <h2 className={heading}>Your activation kit</h2>
            <p className={sub}>
              The fastest way to start: tell your audience it exists. Everything below is ready to paste, and
              it all lives in the Grow tab whenever you need it again.
            </p>

            <div className="mt-6 space-y-3">
              {studio.data.shareAssets.slice(0, 2).map((a) => (
                <div key={a.id} className={card}>
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
                      {a.label}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      data-onboarding-copy={a.id}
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

              <div className={card}>
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
                  Vote widget
                </span>
                <pre className="font-mono mt-3 overflow-x-auto rounded-lg bg-gray-950 p-3 text-[11px] text-gray-100">
                  <code>{studio.data.widgetSnippet}</code>
                </pre>
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                  Drop it on your site and fans vote without leaving the page. Full instructions in Grow.
                </p>
              </div>

              <div className={card}>
                <div className="font-author text-base font-semibold text-gray-900 dark:text-white">
                  We do this bit with you
                </div>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  Founding partners get a standing line to our team, not a support queue.
                </p>
                <Button variant="secondary" size="sm" className="mt-4" asChild>
                  <a href={BOOKING_URL} target="_blank" rel="noopener noreferrer">
                    Book onboarding call ↗
                  </a>
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer nav */}
      <div className="sticky bottom-0 border-t border-gray-200 bg-[#FAFAF8]/90 backdrop-blur dark:border-white/10 dark:bg-[#0b0b0f]/90">
        {/* Last staged element. `initial` only runs on mount — and the wizard
            always mounts on step 1 — so this fades in once with the title card
            and never re-animates on step changes. Deliberately NOT disabled or
            pointer-events:none during the sequence: the fanfare must never
            hold the user hostage. */}
        <motion.div
          {...stage(STAGE_DELAYS.footer)}
          className="mx-auto flex max-w-[860px] items-center justify-between gap-3 px-4 py-4 sm:px-6"
        >
          <button
            type="button"
            data-onboarding-back
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="text-sm text-gray-500 transition-colors hover:text-gray-900 disabled:opacity-30 dark:hover:text-white"
          >
            ← Back
          </button>
          <div className="flex items-center gap-3">
            <span className="font-mono hidden text-[11px] tabular-nums text-gray-400 sm:inline">
              {step + 1} / {STEPS.length}
            </span>
            <Button
              size="sm"
              data-onboarding-next
              onClick={() => (isLast ? onFinish() : setStep((s) => s + 1))}
            >
              {isLast ? "Enter your studio" : "Continue"}
            </Button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
