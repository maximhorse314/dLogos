"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { imageUrlOr } from "@/lib/images/renderable";
import { copyText } from "./copyText";
import { DreamGuestPicker } from "./DreamGuestPicker";
import { PartnerOrgs } from "./PartnerOrgs";
import { searchBeneficiaries } from "./studioLogic";
import { TeamCard } from "./TeamCard";
import { MAX_CAUSES } from "./useStudio";
import type { StudioState } from "./useStudio";
import s from "../hostStudio4.module.css";

interface OnboardingWizardProps {
  studio: StudioState;
  /** Enter the studio — same destination for "finish" and "skip". */
  onFinish: () => void;
}

// "Your page" was a step here once; cut 2026-08-05 per Ankit — page
// customization lives in the Your Page tab, and its slot went to the thing a
// host actually leans in for: naming their dream guests.
const STEPS = ["Welcome", "Dream guests", "Your causes", "Your team", "Activation kit"] as const;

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
/** The curtain's fade-out. A timer, never animationend (g50). */
const EXIT_MS = 260;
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

  // Dream guests are held HERE, not posted per keystroke: the picker's chips
  // stay freely removable while the host is on the step, and the picks post
  // through to the real board (studio.startNomination — the same pipeline the
  // audience's requests land in, at zero votes) only when they move on.
  // committedRef stops a Back-then-Continue from opening the same request
  // twice; startNomination's own name dedupe is the second net.
  const [dreamPicks, setDreamPicks] = useState<string[]>([]);
  const committedRef = useRef<Set<string>>(new Set());
  const commitDreamPicks = useCallback(() => {
    for (const name of dreamPicks) {
      const key = name.toLowerCase();
      if (committedRef.current.has(key)) continue;
      if (studio.startNomination(name, "Named by the host at onboarding.") !== null) {
        committedRef.current.add(key);
      }
    }
  }, [dreamPicks, studio]);

  // Leaving is a short curtain fade so "Enter your studio" REVEALS the studio
  // rather than snapping to it. Completion rides a timer, not the animation
  // (g50); reduced motion enters the studio immediately.
  const [leaving, setLeaving] = useState(false);
  const finishedRef = useRef(false);
  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    // Picked dream guests survive even a skip: the host typed them on
    // purpose, and losing them to "Skip for now" would be the silent-failure
    // shape this repo forbids.
    commitDreamPicks();
    if (reduce) {
      onFinish();
      return;
    }
    setLeaving(true);
    window.setTimeout(onFinish, EXIT_MS);
  }, [commitDreamPicks, onFinish, reduce]);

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

  // One gentle rise per step change. The outgoing step UNMOUNTS on the same
  // frame (conditional render), so two steps can never paint at once — the
  // overlap class of bug the delphi carousel hit (j398). Step 0 keeps its own
  // staged unfold and is deliberately not wrapped.
  const stepEnter = reduce
    ? {}
    : {
        initial: { opacity: 0, y: 14 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.45, ease: STAGE_EASE },
      };

  // "Welcome to dLogos, Espree." — derived, never hardcoded. A tailored
  // studio (?slug=) can arrive with NO trustworthy host name — prod's `host`
  // field is often a domain or an org — and "Welcome to dLogos." beats
  // greeting a real person by a wrong name.
  const firstName = podcast.hostName.trim().split(/\s+/)[0] ?? "";
  const isLast = step === STEPS.length - 1;

  // The takeover portals to document.body, so body is the right thing to
  // lock: with body pinned and `overscroll-contain` on the overlay, a wheel
  // event can never chain into the studio's scroll container behind it.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // The studio's own vocabulary, not a second one. hs4-h-sec and hs4-eyebrow
  // are the classes every tab head already uses, and hs4-glass is the surface
  // every panel in the studio sits on — so the wizard reads as the first
  // screen OF the studio rather than a modal bolted in front of it.
  const heading = "font-author hs4-h-sec text-gray-900 [text-wrap:balance] dark:text-white";
  const sub = "mt-2 max-w-[560px] text-sm leading-relaxed text-gray-600 [text-wrap:pretty] dark:text-gray-300";
  const card = "hs4-glass p-5";

  // PORTAL, not inline. Rendered where it is mounted this sits inside the
  // shell's `.hs4-above` wrapper (position:relative; z-index:1) inside `.root`
  // (isolation:isolate), which traps any z-index at effective 1 — the sticky
  // tab strip (z-30) and the app navbar (z-50) paint over the takeover.
  //
  // Leaving `.root` used to mean leaving the design system with it, which is
  // why this screen drifted from the studio. It does not have to: CSS-module
  // class names are hashed, not scoped to a subtree, so the module's OWN root
  // class goes on the portal container and every token, the palette remap and
  // the glass recipes come with it — at body level, where no ancestor can trap
  // the z-index. The page mounts this client-side only, so document exists.
  if (typeof document === "undefined") return null;

  return createPortal(
    <motion.div
      data-onboarding
      {...(reduce
        ? {}
        : {
            // No ENTER fade (initial:false): fading in flashes the studio
            // underneath for a beat before covering it. The welcome step's
            // staged unfold is the entrance; only the EXIT animates, so
            // "Enter your studio" lifts the curtain on the studio you set up.
            initial: false,
            animate: { opacity: leaving ? 0 : 1 },
            transition: { duration: EXIT_MS / 1000, ease: STAGE_EASE },
          })}
      // s.overlayRoot is the module's own root — every token, the palette
      // remap, the glass recipes and the canvas gradient the studio itself
      // sits on — pinned to the viewport (see the rule; `.root` alone would
      // lay the overlay out in flow, below the fold). font-dm-sans is restated
      // because the portal left the shell's scope.
      className={`${s.overlayRoot} z-[110] flex flex-col overflow-y-auto overscroll-contain font-dm-sans antialiased ${
        leaving ? "pointer-events-none" : ""
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Founding partner onboarding"
    >
      {/* Rail. hs4-topbar is the studio's own sticky chrome recipe — same
          blur, same tint, same hairline as the tab strip behind the curtain. */}
      <div className="hs4-topbar sticky top-0 z-10">
        <div className="mx-auto flex max-w-[860px] items-center gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {STEPS.map((label, i) => (
              <div key={label} className="flex min-w-0 flex-1 flex-col gap-1.5">
                {/* Three states, not two: the CURRENT bar carries the full gold
                    gradient, the trail behind it dims. Done and current used to
                    share one gold, so "where am I" relied on reading labels. */}
                <span
                  data-onboarding-rail={i}
                  data-rail-state={i < step ? "done" : i === step ? "current" : "ahead"}
                  className={`h-1 rounded-full transition-colors ${
                    i < step
                      ? "bg-[#947845]/55 dark:bg-[#FFCC5F]/40"
                      : i === step
                        ? "bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3"
                        : "bg-gray-300/70 dark:bg-white/10"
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
            onClick={finish}
            className="-mx-2 -my-3 flex flex-shrink-0 items-center gap-1 px-2 py-3 text-xs text-gray-500 transition-colors hover:text-gray-900 dark:hover:text-white"
          >
            Skip for now <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Body.
          pb-24 is not decoration: the footer below STICKS to the bottom of
          this same scrollport, so it hangs over the tail of the content until
          the very last scroll frame. Without the reserve, the closing card of
          every long step spends the whole scroll half-hidden behind the bar,
          which is indistinguishable from a step that got clipped. */}
      <div className="mx-auto flex w-full max-w-[860px] flex-1 flex-col px-4 pb-24 pt-8 sm:px-6 sm:pb-28 sm:pt-12">
        {step === 0 && (
          /* Title card: vertically composed and deliberately sparse. The other
             steps are top-aligned; this one centres on purpose.

             `my-auto`, NOT `justify-center`. A centred flex child that outgrows
             its scrollport overflows in BOTH directions and the overflow above
             the start edge is unreachable — on a 13" laptop that ate the third
             bullet outright. Auto margins centre only the slack that exists,
             so the step degrades into a normal top-aligned scroll the moment
             it stops fitting. */
          <div
            data-onboarding-step="welcome"
            className="my-auto flex flex-col py-2"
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
              className="font-author mt-6 font-semibold tracking-[-0.025em] text-gray-900 [text-wrap:balance] dark:text-white"
              // Capped by VIEWPORT HEIGHT as well as width. A width-only clamp
              // renders the same 88px headline on a 1440x900 laptop as on a
              // 1440x1200 monitor, and on the short one the step no longer
              // fits — which is exactly how the third bullet went missing. The
              // vh cap only ever bites on a short viewport.
              style={{ fontSize: "min(clamp(2.5rem, 5.4vw, 4.75rem), 8.6vh)", lineHeight: 0.95 }}
            >
              Welcome to dLogos{firstName ? `, ${firstName}` : ""}.
            </motion.h2>

            <motion.div {...stage(STAGE_DELAYS.identity)} className="mt-8">
              <div className="flex items-center gap-3">
                {/* Gradient frame directly on the artwork — no paper spacer,
                    matching the masthead's .hs4-showart (Ankit's call). */}
                <div
                  className="flex-shrink-0 rounded-[10px] p-[2px]"
                  style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the resolved URL verbatim. */}
                  <img
                    src={imageUrlOr(podcast.imageUrl ?? undefined, "")}
                    alt={podcast.name}
                    data-welcome-artwork
                    className="h-10 w-10 rounded-[8px] object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <div className="font-author text-sm font-semibold text-gray-900 dark:text-white">
                    {podcast.name}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">{podcast.tagline}</div>
                </div>
              </div>
            </motion.div>

            <ol className="mt-9 space-y-5 sm:space-y-6">
              {WELCOME_BULLETS.map((text, i) => (
                <motion.li
                  key={text}
                  data-welcome-bullet={i}
                  {...stage(STAGE_DELAYS.bullets + i * STAGE_DELAYS.bulletStep)}
                  className="flex items-baseline gap-4 sm:gap-6"
                >
                  {/* The single accent device, used identically on all three. */}
                  <span
                    aria-hidden
                    className="font-mono w-7 flex-shrink-0 text-sm tabular-nums tracking-[0.1em] text-[#947845] dark:text-[#FFCC5F] sm:text-base"
                  >
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {/* text-wrap:balance evens the lines so the long enumeration
                      never drops a single orphan word onto its last line. */}
                  <span className="text-xl leading-snug tracking-[-0.015em] text-gray-900 [text-wrap:balance] dark:text-white sm:text-2xl">
                    {text}
                  </span>
                </motion.li>
              ))}
            </ol>
          </div>
        )}

        {step > 0 && (
        <motion.div key={step} {...stepEnter}>

        {step === 1 && (
          <div data-onboarding-step="guests">
            <h2 className={heading}>Who are your dream guests?</h2>
            <p className={sub}>
              Name the people you most want on the show. Each one opens as a request on your board, and your
              fans rally votes behind it. Search dLogos, or add a name as written.
            </p>

            <div className={`${card} mt-8`}>
              <DreamGuestPicker
                picks={dreamPicks}
                onAdd={(name) => setDreamPicks((prev) => [...prev, name])}
                onRemove={(name) => setDreamPicks((prev) => prev.filter((p) => p !== name))}
              />
            </div>
            <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
              They land under Guest Requests when you continue. You can open more from the studio any time.
            </p>
          </div>
        )}

        {step === 2 && (
          <div data-onboarding-step="causes">
            <h2 className={heading}>Where the money goes</h2>
            {/* The mechanism spelled out in order (Ankit, 2026-08-05: the old
                line assumed the reader already knew fans pledge). Fan pledges
                → charged only when the episode happens → distributed to the
                host's causes. */}
            <p className={sub}>
              Empower your fans to pledge money towards causes you care about. A fan pledges to back an
              episode. When it happens, their pledge is charged and distributed to the causes you pick here.
              Choose up to {MAX_CAUSES}. You can change them whenever you like.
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
                    className={`hs4-glass flex flex-col p-4 text-left transition-colors ${
                      on ? "hs4-glass-sel" : "hover:border-dld-violet/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-author font-semibold text-gray-900 dark:text-white">{c.name}</span>
                      {on && <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-dld-violet" />}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-gray-500 dark:text-gray-400">{c.mission}</p>
                    {/* The cause is a field of work; these are the accounts it
                        actually reaches. Pushed to the card's foot with mt-auto
                        so the rows line up across a grid of uneven missions. */}
                    <PartnerOrgs orgs={c.orgs} className="mt-auto pt-4" />
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
              <p>
                <span data-onboarding-cause-count className="tabular-nums">
                  {studio.selectedCauseIds.length} of {MAX_CAUSES}
                </span>{" "}
                selected
              </p>
              {/* Named because the logos above are other people's brands and a
                  host is entitled to know who vouched for them before money
                  moves. every.org is the directory dLogos already pays through. */}
              <p>
                Destinations are 501(c)(3)s verified through{" "}
                <a
                  href="https://www.every.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-dld-violet hover:underline"
                >
                  every.org
                </a>
                .
              </p>
            </div>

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
                              {/* Same marks as the cards above, so a searched
                                  area and a listed one make the same promise. */}
                              <PartnerOrgs orgs={o.orgs} max={2} className="mt-2" />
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
                    {/* Real card headings, not faint mono eyebrows — the same
                        weight the studio's own cards carry (Ankit's ask). */}
                    <span className="font-author text-base font-semibold text-gray-900 dark:text-white">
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
                <span className="font-author text-base font-semibold text-gray-900 dark:text-white">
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

        </motion.div>
        )}
      </div>

      {/* Footer nav. Same glass as the rail, and it STICKS, so every step's
          body carries bottom padding to clear it (see the body wrapper) —
          without that the last card sits under the bar until you scroll to
          the very end, which reads as content cut off. */}
      <div className="hs4-bottombar sticky bottom-0">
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
            className="-mx-2 -my-3 px-2 py-3 text-sm text-gray-500 transition-colors hover:text-gray-900 disabled:opacity-30 dark:hover:text-white"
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
              onClick={() => {
                // Leaving the dream-guests step forward is the commit point:
                // the picks post through to the real board right here, so the
                // host sees the toasts while the promise is fresh.
                if (step === 1) commitDreamPicks();
                if (isLast) {
                  finish();
                } else {
                  setStep((s) => s + 1);
                }
              }}
            >
              {isLast ? "Enter your studio" : "Continue"}
            </Button>
          </div>
        </motion.div>
      </div>
    </motion.div>,
    document.body
  );
}
