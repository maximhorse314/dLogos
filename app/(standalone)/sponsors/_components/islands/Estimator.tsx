"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { SPONSOR_TOPICS, budgetIdFor } from "../../_lib/brief";
import type { SponsorTier } from "@/lib/nomination/sponsorTiers";
import {
  BUDGET,
  CAMPAIGN_BASIS,
  HOST_READ_CPM,
  IMPRESSIONS_PER_VOTE,
  TIER_PRICES,
  bestTierFor,
  budgetHint,
  cpmRange,
  formatCpm,
  formatRange,
  formatUsd,
  hostReadReach,
  priceOf,
  rankByFit,
  reachFor,
  type Range,
} from "../../_lib/estimate";
import { formatWhole, plural } from "../../../_audience/format";
import type { EstimatorNomination } from "../../_lib/types";
import { Plate, Ring } from "../marks";
import { prefillBrief } from "./briefBus";
import { BRIEF_FIRST_INPUT_ID, BRIEF_SECTION_ID } from "./ids";
import s from "../sponsors.module.css";

/**
 * "Find a conversation that fits": the sponsorship estimate, in four steps.
 *
 * 1. Topics: the registry domains that have live nominations.
 * 2. Budget per nomination.
 * 3. A live nomination, ranked by topic fit, then votes (`rankByFit`).
 * 4. The sponsorship: the placement, the tier, the expected reach and the
 *    effective CPM next to the same money spent on host-read ads.
 *
 * Every number is the live nomination's votes run through `_lib/estimate.ts`,
 * labelled an estimate with its basis. The last step hands everything to the
 * brief form (`briefBus.ts`), so the request carries what the buyer picked.
 *
 * Opened by any `[data-estimate]` link through `EstimatorHost`, which loads this
 * module on the first such click; without JS that link is a jump to the section
 * that explains the estimator.
 */

const STEPS = ["topics", "budget", "pick", "result"] as const;
type Step = 0 | 1 | 2 | 3;
const LIST_SIZE = 4;
/** Below this, the result says the page is early, so a small reach reads as a stage, not a verdict. */
const EARLY_PAGE_VOTES = 100;

const PREVIEW: Record<SponsorTier, { label: string; note: string }> = {
  gold: { label: "Nomination presented by", note: "Above the guest and the show, and on the share card fans post." },
  silver: { label: "Silver sponsors", note: "In the sponsors section, with your tagline and your note on why." },
  bronze: { label: "Bronze sponsors", note: "In the sponsors list, with a link to your site." },
};

function Bar({ label, range, max, tone }: { label: string; range: Range; max: number; tone: "coral" | "muted" }) {
  const left = (range.low / max) * 100;
  const width = Math.max(2, ((range.high - range.low) / max) * 100);
  return (
    <div className={s.bar} data-tone={tone}>
      <span className={s.barLabel}>{label}</span>
      <span className={s.barTrack} aria-hidden="true">
        <span className={s.barFill} style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }} />
      </span>
      <span className={s.barValue}>{formatRange(range)}</span>
    </div>
  );
}

export function Estimator({
  nominations,
  topics,
  open,
  surface,
  onClose,
}: {
  nominations: EstimatorNomination[];
  topics: { name: string; count: number }[];
  open: boolean;
  /** Where it was opened from (the analytics surface). */
  surface: string;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [budget, setBudget] = useState<number>(BUDGET.initial);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [tierChoice, setTierChoice] = useState<SponsorTier | null>(null);
  const [brand, setBrand] = useState("");
  const [showAll, setShowAll] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  // The next opening starts at the first step; the picks stay.
  const setOpen = (next: false) => {
    setStep(0);
    if (!next) onClose();
  };

  // While open: Escape closes it and the page behind does not scroll.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      html.style.overflow = before;
    };
  }, [open]);

  // Every topic is offered, with how many live nominations it has; a topic with none can
  // still be picked (the brief can ask for a conversation that has no page yet).
  const counts = new Map(topics.map((t) => [t.name, t.count]));
  const topicChips = SPONSOR_TOPICS.map((name) => ({ name, count: counts.get(name) ?? 0 }));
  const ranked = useMemo(() => rankByFit(nominations, picked), [nominations, picked]);
  const anyFit = ranked.some((n) => n.fit > 0);
  const chosen = ranked.find((n) => n.id === chosenId) ?? ranked[0] ?? null;
  const tier: SponsorTier = tierChoice ?? bestTierFor(budget) ?? "bronze";
  const price = priceOf(tier);
  const reach = chosen ? reachFor(chosen.votes) : null;
  const cpms = reach ? cpmRange(price, reach) : null;
  const ads = hostReadReach(price);
  const scale = Math.max(reach?.high ?? 0, ads.high) * 1.08 || 1;
  const list = showAll ? ranked.slice(0, LIST_SIZE * 2) : ranked.slice(0, LIST_SIZE);

  const track = (name: (typeof STEPS)[number] | "brief") =>
    captureEvent(ANALYTICS_EVENTS.sponsors.estimatorStep, {
      step: name,
      surface,
      topics: picked,
      budget,
      tier,
      nomination_href: chosen?.href ?? null,
    });

  const go = (next: Step) => {
    setStep(next);
    track(STEPS[next]);
  };

  const togglePick = (name: string) => {
    setPicked((cur) => (cur.includes(name) ? cur.filter((t) => t !== name) : [...cur, name]));
    setChosenId(null);
  };

  const requestBrief = () => {
    track("brief");
    prefillBrief({
      tier,
      budget: budgetIdFor(budget),
      topics: picked,
      nomination: chosen ? { label: `${chosen.guest} on ${chosen.show}`, href: chosen.href } : null,
      brand: brand.trim() || undefined,
      source: "estimator",
    });
    setOpen(false);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    // After the dialog has closed and handed focus back.
    window.setTimeout(() => {
      document.getElementById(BRIEF_SECTION_ID)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      window.setTimeout(
        () => (document.getElementById(BRIEF_FIRST_INPUT_ID) as HTMLInputElement | null)?.focus({ preventScroll: true }),
        reduce ? 0 : 600,
      );
    }, 0);
  };

  if (!open) return null;

  const cta = brand.trim() ? `Request the ${brand.trim()} brief` : "Request this brief";

  return (
    <div
      className={s.scrim}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div ref={dialogRef} className={s.dialog} role="dialog" aria-modal="true" aria-labelledby="estimator-title" tabIndex={-1}>
        <div className={s.dialogTop}>
          <div className={s.progress} aria-hidden="true">
            {STEPS.map((key, i) => (
              <span key={key} className={s.progressSeg} data-on={i <= step ? "" : undefined} />
            ))}
          </div>
          <span className={s.dialogKicker}>Step {step + 1} of {STEPS.length}</span>
          <button type="button" className={s.closeBtn} aria-label="Close the estimator" onClick={() => setOpen(false)}>
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className={s.dialogBody}>
          {step === 0 && (
            <div className={s.stepPane} key="topics">
              <div className={s.stepHeadBlock}>
                <h2 id="estimator-title" className={s.dialogTitle}>
                  Which conversations fit your business?
                </h2>
                <p className={s.dialogSub}>Pick a few. We rank the live nominations by fit.</p>
              </div>
              <div className={s.chips} role="group" aria-label="Topics">
                {topicChips.map((topic) => {
                  const on = picked.includes(topic.name);
                  return (
                    <button
                      key={topic.name}
                      type="button"
                      className={s.chip}
                      aria-pressed={on}
                      onClick={() => togglePick(topic.name)}
                    >
                      {topic.name}
                      {topic.count > 0 && <span className={s.chipCount}>{topic.count}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className={s.stepPane} key="budget">
              <div className={s.stepHeadBlock}>
                <h2 id="estimator-title" className={s.dialogTitle}>
                  What’s your budget per nomination?
                </h2>
              </div>
              <div className={s.budget}>
                <span className={s.budgetFigure}>{formatUsd(budget)}</span>
                <input
                  type="range"
                  className={s.budgetRange}
                  min={BUDGET.min}
                  max={BUDGET.max}
                  step={BUDGET.step}
                  value={budget}
                  onChange={(e) => {
                    setBudget(Number(e.target.value));
                    setTierChoice(null);
                  }}
                  aria-label="Budget per nomination"
                  aria-valuetext={formatUsd(budget)}
                  style={{ "--fill": `${((budget - BUDGET.min) / (BUDGET.max - BUDGET.min)) * 100}%` } as React.CSSProperties}
                />
                <div className={s.budgetTicks} aria-hidden="true">
                  {TIER_PRICES.map((t) => (
                    <span
                      key={t.tier}
                      className={s.budgetTick}
                      data-reached={budget >= t.fromUsd ? "" : undefined}
                      style={{ left: `${((t.fromUsd - BUDGET.min) / (BUDGET.max - BUDGET.min)) * 100}%` }}
                    >
                      {t.label}
                    </span>
                  ))}
                </div>
                <span className={s.budgetHint}>{budgetHint(budget)}</span>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className={s.stepPane} key="pick">
              <div className={s.stepHeadBlock}>
                <h2 id="estimator-title" className={s.dialogTitle}>
                  Pick a conversation.
                </h2>
                <p className={s.dialogSub}>
                  {picked.length === 0
                    ? "Live nominations, the most votes first."
                    : anyFit
                      ? "Live nominations on your topics, the most votes first."
                      : "No live nomination covers those topics yet. These have the most votes, and your brief can name the one you want."}
                </p>
              </div>
              {ranked.length === 0 ? (
                <p className={s.dialogEmpty}>
                  Live nominations could not be read right now. Send a brief and we will match you by hand.
                </p>
              ) : (
                <div className={s.pickList}>
                  {list.map((n) => {
                    const full = picked.length > 0 && n.fit === picked.length;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        className={s.pickRow}
                        data-active={chosen?.id === n.id ? "" : undefined}
                        onClick={() => {
                          setChosenId(n.id);
                          go(3);
                        }}
                      >
                        <span className={s.pickMarks}>
                          <Ring initials={n.guestInitials} image={n.guestImage} size={44} />
                          <Plate initials={n.showInitials} image={n.showImage} size={44} />
                        </span>
                        <span className={s.pickText}>
                          <span className={s.pickGuest}>{n.guest}</span>
                          <span className={s.pickShow}>{n.show}</span>
                        </span>
                        <span className={s.pickMeta}>
                          <span className={s.pickVotes}>{plural(n.votes, "vote", "votes")}</span>
                          {picked.length > 0 && (
                            <span className={s.fitBadge} data-full={full ? "" : undefined} data-none={n.fit === 0 ? "" : undefined}>
                              {n.fit} of {picked.length} {picked.length === 1 ? "topic" : "topics"}
                            </span>
                          )}
                          {n.votes7d > 0 && <span className={s.pickWeek}>+{formatWhole(n.votes7d)} this week</span>}
                        </span>
                      </button>
                    );
                  })}
                  {ranked.length > LIST_SIZE && (
                    <button type="button" className={s.moreBtn} onClick={() => setShowAll((v) => !v)}>
                      {showAll ? "Show fewer" : `Show ${Math.min(LIST_SIZE, ranked.length - LIST_SIZE)} more`}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 3 && chosen && reach && (
            <div className={s.stepPane} key="result">
              <div className={s.stepHeadBlock}>
                <h2 id="estimator-title" className={s.dialogTitle}>
                  Here’s your sponsorship.
                </h2>
                <p className={s.dialogSub}>
                  {chosen.guest} on {chosen.show} · {plural(chosen.votes, "vote", "votes")}
                  {chosen.votes7d > 0 && <span className={s.dialogPace}> · +{formatWhole(chosen.votes7d)} this week</span>}
                </p>
              </div>

              <div className={s.preview} data-tier={tier}>
                <div className={s.previewInner}>
                  <span className={s.previewLabel}>{PREVIEW[tier].label}</span>
                  <input
                    className={s.brandInput}
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Type your brand"
                    aria-label="Your brand name"
                    maxLength={40}
                    autoComplete="organization"
                  />
                  <span className={s.previewNote}>{PREVIEW[tier].note}</span>
                </div>
              </div>

              <div className={s.tierPick} role="radiogroup" aria-label="Tier">
                {TIER_PRICES.map((t) => {
                  const over = t.fromUsd > budget;
                  return (
                    <button
                      key={t.tier}
                      type="button"
                      role="radio"
                      aria-checked={t.tier === tier}
                      className={s.tierOpt}
                      data-tier={t.tier}
                      onClick={() => setTierChoice(t.tier)}
                    >
                      <span className={s.tierOptLabel}>{t.label}</span>
                      <span className={s.tierOptPrice}>from {formatUsd(t.fromUsd)}</span>
                      <span className={s.tierOptStatus} data-over={over ? "" : undefined}>
                        {over ? "Over budget" : "In budget"}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className={s.resultFigures}>
                <div className={s.resultFigure}>
                  <span className={s.resultNum}>{formatRange(reach)}</span>
                  <span className={s.resultLabel}>expected impressions, at today’s votes</span>
                </div>
                <div className={s.resultFigure}>
                  <span className={s.resultNum}>{cpms ? formatRange(cpms, formatCpm) : "Not enough votes yet"}</span>
                  <span className={s.resultLabel}>per 1,000 impressions, at {formatUsd(price)}</span>
                </div>
              </div>

              {chosen.votes < EARLY_PAGE_VOTES && (
                <p className={s.earlyNote}>
                  An early page: {plural(chosen.votes, "vote", "votes")} so far. This estimate moves with every vote.
                </p>
              )}

              <div className={s.bars}>
                <Bar label="This sponsorship" range={reach} max={scale} tone="coral" />
                <Bar label="Host-reads, same money" range={ads} max={scale} tone="muted" />
              </div>

              <p className={s.dialogNote}>
                Estimate. Two dLogos campaigns reached {Math.floor(IMPRESSIONS_PER_VOTE.low)} to{" "}
                {Math.round(IMPRESSIONS_PER_VOTE.high)} impressions per vote (the {CAMPAIGN_BASIS.lily.name} campaign,{" "}
                {CAMPAIGN_BASIS.lily.when}, and the two campaigns together); this applies those rates to the page’s
                votes today. Host-reads at the ${HOST_READ_CPM.low} to ${HOST_READ_CPM.high} average CPM,{" "}
                {HOST_READ_CPM.source.name}. We report real numbers every week once you are live.
              </p>
            </div>
          )}
        </div>

        <div className={s.dialogFoot}>
          {step > 0 && (
            <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSmall}`} onClick={() => go((step - 1) as Step)}>
              Back
            </button>
          )}
          <span className={s.dialogFootSpacer} />
          {step < 2 && (
            <button type="button" className={`${s.btn} ${s.btnPrimary} ${s.btnSmall}`} onClick={() => go((step + 1) as Step)}>
              {step === 0 && picked.length === 0 ? "Skip" : "Next"}
            </button>
          )}
          {step === 2 && ranked.length > 0 && (
            <button type="button" className={`${s.btn} ${s.btnPrimary} ${s.btnSmall}`} onClick={() => go(3)}>
              {chosen ? `Use ${chosen.guest}` : "Next"}
            </button>
          )}
          {(step === 3 || (step === 2 && ranked.length === 0)) && (
            <button type="button" className={`${s.btn} ${s.btnPrimary} ${s.btnSmall}`} onClick={requestBrief}>
              {cta}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
