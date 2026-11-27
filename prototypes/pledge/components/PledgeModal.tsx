"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Loader2, Lock, PartyPopper } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { GoldRingAvatar, GreenRingAvatar, PodcastGradientBorder, V3ResponsiveModal } from "@/components/v3";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { imageUrlOr } from "@/lib/images/renderable";
import { CountUpUsd } from "./CountUpUsd";
import { ShareCardsRow } from "./ShareCardsRow";
import { formatUsd } from "./potLogic";
import type { Beneficiary, Milestone, PledgeReceipt, PledgerRole, PotPairing } from "./types";
import type { PotState } from "./usePot";

interface PledgeModalProps {
  isOpen: boolean;
  onClose: () => void;
  pot: PotState;
  pairing: PotPairing;
  beneficiary: Beneficiary;
  windowLabel: string;
  /** Pledging is universal — fan, host, or guest run the SAME flow; role is context. */
  role?: PledgerRole;
}

type Step = "join" | "confirm" | "champion";

const AMOUNT_TILES_CENTS = [2_500, 10_000, 50_000, 250_000];
const MIN_CENTS = 500;
const MAX_CENTS = 25_000_000;
/** Chains the guest→show and show→beneficiary arrows into one sweep. */
const ARROW_STAGGER_MS = 600;

function stepIndex(step: Step): number {
  return step === "join" ? 0 : step === "confirm" ? 1 : 2;
}

/**
 * Join → Confirm → Champion. The whole flow is pledge-only and conditional:
 * the trust line ("charged only if it happens — otherwise nothing") is the
 * biggest type in the modal, the receipt splits fee from the released amount
 * (WilmerHale separate-transaction framing), and the Champion screen is the
 * payoff — pot climbs live, rank reveals, share cards mint.
 */
export function PledgeModal({ isOpen, onClose, pot, pairing, beneficiary, windowLabel, role = "fan" }: PledgeModalProps) {
  const [step, setStep] = useState<Step>("join");
  const [amountCents, setAmountCents] = useState(10_000);
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState("");
  const [processing, setProcessing] = useState(false);
  const [receipt, setReceipt] = useState<PledgeReceipt | null>(null);
  const processingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isFounding = pot.backers.length === 0;

  // Fresh flow every open; clear any in-flight mock charge on open, close and unmount.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setStep("join");
      setProcessing(false);
      setReceipt(null);
    }
  }
  useEffect(() => {
    return () => {
      if (processingTimerRef.current) clearTimeout(processingTimerRef.current);
    };
  }, [isOpen]);

  const commitCustom = useCallback((raw: string) => {
    const dollars = Number(raw.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(dollars) || dollars <= 0) return;
    setAmountCents(Math.min(MAX_CENTS, Math.max(MIN_CENTS, Math.round(dollars * 100))));
  }, []);

  const confirmPledge = useCallback(() => {
    setProcessing(true);
    // Mock charge — the real build swaps this for the SetupIntent confirm.
    processingTimerRef.current = setTimeout(() => {
      setReceipt(pot.pledge(amountCents, role));
      setProcessing(false);
      setStep("champion");
    }, 900);
  }, [pot, amountCents, role]);

  const feeCents = Math.round(amountCents * 0.05);

  return (
    <V3ResponsiveModal isOpen={isOpen} onClose={onClose} hideHeader maxWidth="max-w-lg">
      <div className="px-1 pb-2 sm:px-2">
        {/* Header: step dots + back + close live in the modal chrome. */}
        <div className="flex items-center justify-between pb-1 pt-1">
          <div className="flex h-8 w-8 items-center justify-center">
            {step === "confirm" && !processing && (
              <button
                type="button"
                onClick={() => setStep("join")}
                aria-label="Back to amount"
                className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5" aria-hidden>
            {(["join", "confirm", "champion"] as Step[]).map((s) => (
              <span
                key={s}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  stepIndex(s) === stepIndex(step)
                    ? "w-5 bg-dld-violet"
                    : stepIndex(s) < stepIndex(step)
                      ? "w-1.5 bg-dld-violet/50"
                      : "w-1.5 bg-gray-300 dark:bg-white/15"
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <span className="block h-4 w-4 text-center text-sm leading-4">✕</span>
          </button>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {step === "join" && (
            <motion.div
              key="join"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              {/* Pot context — you're joining something moving, not opening a form. */}
              <div className="font-dm-sans rounded-xl bg-amber-50 px-4 py-2.5 text-center text-[13px] text-amber-900 dark:bg-dld-gold3/10 dark:text-dld-gold2">
                {isFounding ? (
                  <>Yours would be the founding pledge. Rank #1, badge forever.</>
                ) : (
                  <>
                    <span className="font-bold tabular-nums">{formatUsd(pot.totalCents)}</span> committed ·{" "}
                    <span className="font-bold tabular-nums">{pot.backers.length}</span> backers
                    {pot.ladder.next && (
                      <>
                        {" "}
                        · next rung{" "}
                        <span className="font-bold tabular-nums">
                          {formatUsd(pot.ladder.next.thresholdCents, { compact: true })}
                        </span>
                      </>
                    )}
                  </>
                )}
              </div>

              {/* Money flow: guest → show → beneficiary. */}
              <div className="mt-6 flex items-center justify-center gap-3">
                <div className="flex flex-col items-center gap-1.5">
                  <GoldRingAvatar
                    name={pairing.guestName}
                    imageUrl={imageUrlOr(pairing.guestImageUrl)}
                    size="lg"
                  />
                  <span className="font-dm-sans text-[10px] text-gray-500">{pairing.guestName.split(" ").pop()}</span>
                </div>
                <BlinkerArrow size="sm" className="-mt-5" />
                <div className="flex flex-col items-center gap-1.5">
                  <PodcastGradientBorder>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageUrlOr(pairing.showImageUrl)}
                      alt={pairing.showName}
                      className="h-[38px] w-[38px] rounded-[8px] object-cover"
                    />
                  </PodcastGradientBorder>
                  <span className="font-dm-sans text-[10px] text-gray-500">{pairing.showHost}</span>
                </div>
                <BlinkerArrow size="sm" tone="green" delay={ARROW_STAGGER_MS} className="-mt-5" />
                <div className="flex flex-col items-center gap-1.5">
                  <GreenRingAvatar name={beneficiary.name} imageUrl={beneficiary.imageUrl} size="lg" />
                  <span className="font-dm-sans text-[10px] text-gray-500">
                    {beneficiary.name.split(" ").slice(0, 2).join(" ")}
                  </span>
                </div>
              </div>

              <h3 className="font-author mt-6 text-center text-xl font-bold text-gray-900 dark:text-white">
                {role === "host"
                  ? "Put your show behind it"
                  : role === "guest"
                    ? "Back your own appearance"
                    : isFounding
                      ? "Make the founding pledge"
                      : "Back this conversation"}
              </h3>
              {role !== "fan" && (
                <p className="font-dm-sans mt-1 text-center text-xs text-gray-500">
                  {role === "host"
                    ? "Pledging as the show — a host pledge is the strongest signal a booking can get."
                    : `Pledging as ${pairing.guestName}. It tells the show and the crowd: book it, I'll be there.`}
                </p>
              )}

              {/* Whale-anchored tiles — a pot is not a tip jar. */}
              <div className="mt-4 grid grid-cols-4 gap-2">
                {AMOUNT_TILES_CENTS.map((tile) => {
                  const selected = !customOpen && amountCents === tile;
                  return (
                    <button
                      key={tile}
                      type="button"
                      onClick={() => {
                        setCustomOpen(false);
                        setAmountCents(tile);
                      }}
                      className={`font-dm-sans rounded-xl border py-3 text-sm font-bold tabular-nums transition-colors ${
                        selected
                          ? "border-dld-violet bg-dld-violet/10 text-dld-violet dark:text-white"
                          : "border-gray-200 text-gray-700 hover:border-gray-400 dark:border-white/15 dark:text-gray-300 dark:hover:border-white/40"
                      }`}
                    >
                      {formatUsd(tile, { compact: true })}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2">
                {customOpen ? (
                  <div className="flex items-center gap-2">
                    <span className="font-dm-sans text-lg font-bold text-gray-500">$</span>
                    {/* No autoFocus: V3ResponsiveModal mounts children twice
                        (desktop dialog + mobile drawer) and the hidden copy
                        would steal it. */}
                    <input
                      inputMode="decimal"
                      value={customValue}
                      onChange={(e) => {
                        setCustomValue(e.target.value);
                        commitCustom(e.target.value);
                      }}
                      placeholder="1,000"
                      className="font-dm-sans w-full rounded-xl border border-dld-violet bg-transparent px-3 py-2.5 text-sm font-bold tabular-nums text-gray-900 outline-none dark:text-white"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomOpen(true);
                      setCustomValue("");
                    }}
                    className="font-dm-sans w-full rounded-xl border border-dashed border-gray-300 py-2.5 text-sm text-gray-500 hover:border-gray-400 hover:text-gray-900 dark:border-white/20 dark:hover:border-white/40 dark:hover:text-white"
                  >
                    Custom amount
                  </button>
                )}
              </div>

              {/* THE trust line — the biggest promise in the flow gets the biggest type. */}
              <div className="mt-6 text-center">
                <p className="font-author text-lg font-bold leading-snug text-gray-900 dark:text-white">
                  Charged only if the episode happens by {windowLabel}.
                  <br />
                  <span className="text-amber-700 dark:text-dld-gold2">Otherwise: nothing. Ever.</span>
                </p>
                <p className="font-dm-sans mt-2 text-xs text-gray-500">
                  Your card saves a commitment today. No charge, no hold.
                </p>
              </div>

              <Button size="lg" className="mt-6 w-full" onClick={() => setStep("confirm")}>
                Pledge {formatUsd(amountCents)}
              </Button>

              <p className="font-dm-sans mt-3 text-center text-[11px] text-gray-400 dark:text-gray-500">
                Want to fund promotion now instead?{" "}
                <button
                  type="button"
                  onClick={() => toast("Boosting is its own flow. It stays exactly where it is today.")}
                  className="underline underline-offset-2 hover:text-gray-600 dark:hover:text-gray-300"
                >
                  Boost →
                </button>
              </p>
            </motion.div>
          )}

          {step === "confirm" && (
            <motion.div
              key="confirm"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              <h3 className="font-author text-center text-xl font-bold text-gray-900 dark:text-white">
                Your pledge, in one card
              </h3>

              <dl className="font-dm-sans mt-5 divide-y divide-gray-200 rounded-2xl border border-gray-200 text-sm dark:divide-white/10 dark:border-white/15">
                <div className="flex items-baseline justify-between gap-4 px-4 py-3">
                  <dt className="text-gray-500">You pledge</dt>
                  <dd className="text-right text-base font-bold tabular-nums text-gray-900 dark:text-white">
                    {formatUsd(amountCents)}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 px-4 py-3">
                  <dt className="text-gray-500">Charged when</dt>
                  <dd className="max-w-[60%] text-right font-semibold text-gray-900 dark:text-white">
                    {pairing.guestName} appears on {pairing.showName} — by {windowLabel}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 px-4 py-3">
                  <dt className="text-gray-500">Released to {beneficiary.name.split(" ").slice(0, 2).join(" ")}</dt>
                  <dd className="text-right font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {formatUsd(amountCents - feeCents)}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 px-4 py-3">
                  <dt className="text-gray-500">Platform fee</dt>
                  <dd className="text-right tabular-nums text-gray-700 dark:text-gray-300">{formatUsd(feeCents)}</dd>
                </div>
              </dl>

              <p className="font-dm-sans mt-3 text-center text-[12px] leading-relaxed text-gray-500">
                You&rsquo;re directing this contribution to {beneficiary.name}; dLogos collects as agent.
                Cancel anytime before the episode.
              </p>

              {/* Mock card element — clearly a prop, no real fields. */}
              <div className="font-dm-sans mt-5 flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-400 dark:border-white/15 dark:bg-white/[0.04] dark:text-gray-500">
                <span className="tabular-nums tracking-wider">4242 4242 4242 4242 · 04/28</span>
                <Lock className="h-4 w-4" />
              </div>
              <p className="font-mono mt-1.5 text-center text-[10px] uppercase tracking-wide text-gray-400 dark:text-gray-600">
                Prototype — no real card, no real charge
              </p>

              <Button size="lg" className="mt-5 w-full" onClick={confirmPledge} disabled={processing}>
                {processing ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" /> Saving your commitment…
                  </span>
                ) : (
                  `Confirm ${formatUsd(amountCents)} pledge`
                )}
              </Button>

              <p className="font-dm-sans mt-3 text-center text-[11px] text-gray-400 dark:text-gray-500">
                <button
                  type="button"
                  onClick={() =>
                    toast("Receipts come from the charity itself when pledges are released. Tax treatment varies.")
                  }
                  className="underline underline-offset-2 hover:text-gray-600 dark:hover:text-gray-300"
                >
                  Receipts &amp; taxes
                </button>
              </p>
            </motion.div>
          )}

          {step === "champion" && receipt && (
            <motion.div
              key="champion"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
            >
              {receipt.crossed.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.4 }}
                  className="mb-4 rounded-2xl bg-gradient-to-r from-amber-500/15 via-amber-400/20 to-yellow-500/15 px-4 py-3 text-center ring-1 ring-amber-500/40"
                >
                  <div className="font-dm-sans flex items-center justify-center gap-2 text-sm font-bold text-amber-800 dark:text-dld-gold2">
                    <PartyPopper className="h-4 w-4" />
                    You pushed pledges past {formatUsd(receipt.crossed[0].thresholdCents, { compact: true })}.{" "}
                    {receipt.crossed[0].name} unlocked
                  </div>
                  <p className="font-dm-sans mt-0.5 text-xs text-amber-700/80 dark:text-dld-gold2/70">
                    {receipt.crossed[0].unlock}
                  </p>
                </motion.div>
              )}

              <div className="text-center">
                <div className="font-dm-sans text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-700 dark:text-dld-gold2">
                  Pledged
                </div>
                <PotClimb receipt={receipt} />
                <p className="font-dm-sans mt-1 text-xs uppercase tracking-wide text-gray-500">and climbing</p>

                <h3 className="font-author mt-5 text-2xl font-bold text-gray-900 dark:text-white">
                  {receipt.rank === 1 && pot.backers.find((b) => b.isYou)?.isFounder
                    ? "Yours is the founding pledge."
                    : `You're #${receipt.rank} on the board.`}
                </h3>
                <p className="font-dm-sans mt-1 text-sm text-gray-500">
                  {formatUsd(receipt.releasedCents)} rides on this conversation, in your name.
                </p>
              </div>

              <div className="mt-6">
                <div className="font-dm-sans mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-500">
                  Champion it. Right now
                </div>
                <ShareCardsRow pairing={pairing} beneficiary={beneficiary} receipt={receipt} role={role} />
              </div>

              <Button size="lg" variant="secondary" className="mt-4 w-full" onClick={onClose}>
                See the board
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </V3ResponsiveModal>
  );
}

/** Pot number that climbs from the pre-pledge total to the new one after a beat. */
function PotClimb({ receipt }: { receipt: PledgeReceipt }) {
  const previousTotal = receipt.newTotalCents - receipt.amountCents;
  const [cents, setCents] = useState(previousTotal);
  useEffect(() => {
    const timer = setTimeout(() => setCents(receipt.newTotalCents), 350);
    return () => clearTimeout(timer);
  }, [receipt.newTotalCents]);
  return (
    <CountUpUsd
      cents={cents}
      className="font-author mt-1 block bg-gradient-to-r from-amber-700 via-amber-600 to-yellow-700 bg-clip-text text-5xl font-black tabular-nums text-transparent dark:from-dld-gold1 dark:via-dld-gold2 dark:to-dld-gold3"
    />
  );
}
