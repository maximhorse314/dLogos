"use client";

import React, { useCallback, useMemo, useRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronUp, ChevronsRight, Flame, HelpCircle, ListOrdered, MessageSquareText, Share2, TrendingUp, UserPlus, X } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { firstChar, getInitials } from "@/utils/utils";
import { marqueeLoop, type WelcomeAct, type WelcomeModel, type WelcomeStat, type WelcomeVariant } from "./welcomeLogic";
import type { WelcomeActionId, WelcomePage } from "./welcomeAnalytics";
import { Face, GOLD_RING, MysteryGlyph, VIOLET_PLATE, proxied, type WelcomeMark } from "./welcomeMarks";
import { MascotBackdrop, MascotBubble, MascotScene } from "./MascotStage";
import { useCountUp } from "./useCountUp";
import s from "./welcome.module.css";

/**
 * THE WELCOME MODAL (Brian, 2026-09-28), one shell for every page that greets a newcomer.
 *
 * What a newcomer sees before the page: who and where, the numbers, what is happening, and the
 * ways they can make an impact, each act one tap. It wears the /spin settings panel's
 * register: dark glass, a gold-to-violet hairline, a violet glow, gold on what is theirs, a row
 * of activity that drifts on its own.
 *
 * The pages differ only in what they pass: a nomination names both the person and the show; a
 * podcast page leaves the person as the fan's pick and a speaker page leaves the show, drawn as
 * a "?" (`person` / `show` = null). Copy, numbers and acts come from the page's model
 * (welcomeLogic.ts, pageWelcomeLogic.ts); each act runs the page's own handler.
 *
 * Two designs share everything but the hero (`variant`): "classic" shows the two marks large;
 * "mascot" has DJ the Zeitgeist present them from his deck (MascotStage.tsx).
 */

/** A person or a show as the page knows it: a name, and a raw image URL (proxied here). */
export interface WelcomeMarkInput {
  name: string;
  imageUrl: string | null;
}

export interface WelcomeModalProps {
  page: WelcomePage;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  model: WelcomeModel;
  /** The title's content: the words, with the person in gold and the show in violet. */
  title: React.ReactNode;
  /** The person, or null for "the fan picks" (a "?" in the gold ring). */
  person: WelcomeMarkInput | null;
  /** The show, or null for "the fan picks" (a "?" in the violet plate). */
  show: WelcomeMarkInput | null;
  /** "Maya invited you" on a nomination's shared link; null everywhere else. */
  inviter: { name: string; avatarUrl: string | null } | null;
  /** Which design to draw. Defaults to the classic one. */
  variant?: WelcomeVariant;
  /** The page's own handler for each act the model offers. */
  handlers: Partial<Record<WelcomeAct["id"], () => void>>;
  /** Every act and the dismissal, for analytics. */
  onAction?: (action: WelcomeActionId) => void;
}

/** The person (gold ring) or the show (violet plate), large, with its glow. Also the Champion Hub's. */
export function PairMark({ mark, kind, delay, animate }: { mark: WelcomeMark; kind: "person" | "show"; delay: number; animate: boolean }) {
  const round = kind === "person";
  return (
    <motion.span
      initial={animate ? { scale: 0.6, opacity: 0, y: 8 } : false}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 20, delay }}
      className={`relative block h-[68px] w-[68px] flex-none p-[3px] sm:h-[76px] sm:w-[76px] ${round ? "rounded-full" : "rounded-[18px]"} ${
        round ? "shadow-[0_0_44px_-6px_rgba(255,204,95,0.75)]" : "shadow-[0_0_44px_-6px_rgba(130,107,255,0.9)]"
      }`}
      style={{ background: round ? GOLD_RING : VIOLET_PLATE }}
      aria-hidden="true"
      data-welcome-mark={kind}
      data-welcome-mystery={mark === null ? "" : undefined}
    >
      <span className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-[#1c1240] ${round ? "rounded-full" : "rounded-[15px]"}`}>
        {mark === null ? <MysteryGlyph kind={kind} className="text-[34px]" /> : <Face src={mark.src} name={mark.name} textClass="text-[22px]" />}
      </span>
    </motion.span>
  );
}

function StatTile({ stat, animate, goalPct, onVote }: { stat: WelcomeStat; animate: boolean; goalPct: number; onVote: () => void }) {
  const value = useCountUp(stat.value, animate);
  const color = stat.accent === "gold" ? "text-[#ffcc5f]" : stat.accent === "violet" ? "text-[#c4b8ff]" : "text-white";
  const surface =
    stat.key === "spot"
      ? "bg-[#826bff]/[0.12] ring-[#826bff]/35 shadow-[0_0_36px_-12px_rgba(130,107,255,0.8)]"
      : "bg-white/[0.04] ring-white/10";
  return (
    <div className={`flex flex-col items-center justify-center rounded-2xl px-2 py-2.5 text-center ring-1 sm:px-3 ${surface}`}>
      <p className={`font-author text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums sm:text-[30px] ${color}`} data-welcome-stat={stat.key}>
        {stat.key === "spot" ? "#" : ""}
        {value.toLocaleString("en-US")}
      </p>
      <p className="mt-1 text-[12.5px] leading-tight text-white/55">{stat.label}</p>
      {stat.key === "votes" && goalPct > 0 && (
        <div className="mt-2 h-1.5 w-full max-w-[120px] rounded-full bg-white/10" aria-hidden="true">
          <div className="h-full rounded-full bg-[#826bff] shadow-[0_0_12px_2px_rgba(130,107,255,0.55)]" style={{ width: `${goalPct}%` }} />
        </div>
      )}
      {stat.key === "spot" && (
        <button
          type="button"
          onClick={onVote}
          className="mt-2 inline-flex h-7 items-center justify-center gap-0.5 whitespace-nowrap rounded-full bg-gradient-to-b from-[#9d88ff] to-[#6d4fe6] pl-2 pr-3 text-[12.5px] font-bold text-white shadow-[0_6px_18px_-6px_rgba(130,107,255,0.9)] transition hover:brightness-110 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          data-welcome-tile-vote
        >
          <ChevronUp className="h-3.5 w-3.5 flex-none" strokeWidth={3} aria-hidden="true" />
          Vote now
        </button>
      )}
    </div>
  );
}

/** An act tile's hover ring and icon tint, by family. Shared with the Champion Hub. */
export const ACT_TINTS = {
  violet: {
    ring: "hover:ring-[#826bff]/60 hover:shadow-[0_0_32px_-8px_rgba(130,107,255,0.8)]",
    tint: "bg-gradient-to-br from-[#a594ff] to-[#6d4fe6] text-white",
  },
  gold: {
    ring: "hover:ring-[#ffcc5f]/50 hover:shadow-[0_0_32px_-8px_rgba(255,204,95,0.6)]",
    tint: "bg-gradient-to-br from-[#ffe08a] to-[#e0a93a] text-[#2a1c05]",
  },
  emerald: {
    ring: "hover:ring-emerald-300/50 hover:shadow-[0_0_32px_-8px_rgba(52,211,153,0.6)]",
    tint: "bg-gradient-to-br from-emerald-300 to-emerald-500 text-[#06281c]",
  },
  sky: {
    ring: "hover:ring-sky-300/50 hover:shadow-[0_0_32px_-8px_rgba(125,211,252,0.6)]",
    tint: "bg-gradient-to-br from-sky-300 to-sky-500 text-[#04202e]",
  },
} as const;

const ACT_STYLE: Record<WelcomeAct["id"], { ring: string; tint: string; icon: React.ReactNode }> = {
  vote: { ...ACT_TINTS.violet, icon: <ChevronUp className="h-5 w-5" strokeWidth={2.5} /> },
  nominate: { ...ACT_TINTS.violet, icon: <UserPlus className="h-5 w-5" strokeWidth={2.25} /> },
  ask: { ...ACT_TINTS.emerald, icon: <HelpCircle className="h-5 w-5" strokeWidth={2.25} /> },
  voice: { ...ACT_TINTS.gold, icon: <MessageSquareText className="h-5 w-5" strokeWidth={2.25} /> },
  board: { ...ACT_TINTS.gold, icon: <ListOrdered className="h-5 w-5" strokeWidth={2.25} /> },
  share: { ...ACT_TINTS.sky, icon: <Share2 className="h-5 w-5" strokeWidth={2.25} /> },
};

export function WelcomeModal({
  page,
  open,
  onOpenChange,
  model,
  title,
  person,
  show,
  inviter,
  variant = "classic",
  handlers,
  onAction,
}: WelcomeModalProps) {
  const reduce = useReducedMotion() ?? false;
  const animate = !reduce;
  const mascot = variant === "mascot";
  const panelRef = useRef<HTMLDivElement>(null);

  const personName = person?.name ?? null;
  const personUrl = person?.imageUrl ?? null;
  const showName = show?.name ?? null;
  const showUrl = show?.imageUrl ?? null;
  const personMark = useMemo<WelcomeMark>(
    () => (personName === null ? null : { name: personName, src: proxied(personUrl, true) }),
    [personName, personUrl],
  );
  const showMark = useMemo<WelcomeMark>(
    () => (showName === null ? null : { name: showName, src: proxied(showUrl) }),
    [showName, showUrl],
  );

  /*
   * Close first, act second (the Champion Hub's rule): every act opens another takeover or
   * scrolls the page, and both misbehave under an open dialog. The act waits out the close, and
   * focus is not handed back to the page, which would cancel a scroll under way.
   */
  const actedRef = useRef(false);
  // A close that did not come from one of our own buttons (the X, Escape, a click outside) is a
  // dismissal, and is counted once.
  const settledRef = useRef(false);
  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next && !settledRef.current) onAction?.("dismiss");
      settledRef.current = false;
      onOpenChange(next);
    },
    [onAction, onOpenChange],
  );
  const run = useCallback(
    (action: WelcomeAct["id"]) => {
      onAction?.(action);
      actedRef.current = true;
      settledRef.current = true;
      handleOpenChange(false);
      const fn = handlers[action];
      if (fn) window.setTimeout(fn, 260);
    },
    [onAction, handleOpenChange, handlers],
  );
  const explore = () => {
    onAction?.("explore");
    settledRef.current = true;
    handleOpenChange(false);
  };

  // One copy of the strip always fills the modal, so the loop never shows its end.
  const loop = useMemo(() => marqueeLoop(model.chips), [model.chips]);
  // The drift speed follows the number of chips, so the pace reads the same for 3 or 14.
  const marqueeDuration = `${loop.length * 5}s`;
  // The spot tile carries the small Vote now, so it gets a little more width than its neighbours.
  const statGrid =
    model.stats.length === 1
      ? { className: "mx-auto max-w-[200px] grid-cols-1", style: undefined }
      : { className: "", style: { gridTemplateColumns: model.stats.map((st) => (st.key === "spot" ? "minmax(0,1.3fr)" : "minmax(0,1fr)")).join(" ") } };

  const inviterLine = model.inviterLine ? (
    <div className={`mb-1.5 flex items-center gap-2 text-[13.5px] font-semibold text-[#ffcc5f] ${mascot ? "" : "justify-center"}`}>
      {inviter && (
        <span aria-hidden="true">
          <HexagonVoterAvatar src={inviter.avatarUrl} alt="" initials={firstChar(inviter.name).toUpperCase()} size="xs" />
        </span>
      )}
      <span data-welcome-inviter>{model.inviterLine}</span>
    </div>
  ) : null;
  const titleNode = (
    <DialogPrimitive.Title
      className={`text-balance font-author font-semibold leading-[1.06] tracking-[-0.025em] ${
        mascot ? "max-w-[22ch] text-left text-[clamp(26px,4.4vw,31px)]" : "mx-auto max-w-[24ch] text-center text-[clamp(26px,4.6vw,34px)]"
      }`}
    >
      {title}
    </DialogPrimitive.Title>
  );
  const description = (
    <DialogPrimitive.Description
      className={`mt-2 text-pretty text-[14.5px] leading-relaxed text-white/65 ${mascot ? "max-w-[46ch] text-left" : "mx-auto max-w-[50ch] text-center"}`}
    >
      {model.sub}
    </DialogPrimitive.Description>
  );
  const textEntrance = {
    initial: animate ? { opacity: 0, y: 10 } : (false as const),
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.45, delay: 0.25, ease: [0.2, 0, 0, 1] as const },
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[110] bg-[#07050d]/70 backdrop-blur-md data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => {
            // Land on the panel itself: no focus ring on the X before anyone has pressed a key,
            // and Tab still walks the dialog from the top.
            e.preventDefault();
            panelRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(e) => {
            if (actedRef.current) {
              e.preventDefault();
              actedRef.current = false;
            }
          }}
          className="fixed inset-x-0 bottom-0 z-[110] mx-auto flex max-h-[94dvh] w-full max-w-[680px] flex-col outline-none sm:inset-x-4 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2"
          data-nomination-welcome={page === "nomination" ? "" : undefined}
          data-page-welcome={page}
          data-welcome-variant={variant}
        >
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            initial={animate ? { y: 60, opacity: 0, scale: 0.97 } : false}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[32px] border border-white/10 bg-[#0d0a18]/95 text-white shadow-[0_40px_140px_-20px_rgba(130,107,255,0.55)] outline-none backdrop-blur-2xl sm:rounded-[32px]"
          >
            {/* Gold on the left, violet on the right: the person and the show, in one hairline. */}
            <span className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-gradient-to-r from-transparent via-[#ffcc5f] to-[#826bff]" aria-hidden="true" />
            <span className="mx-auto mt-2.5 block h-1 w-10 flex-none rounded-full bg-white/20 sm:hidden" aria-hidden="true" />

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {/* ── Who, where, and how far along ─────────────────────── */}
              <div className="relative overflow-hidden px-5 pb-4 pt-3 sm:px-8 sm:pt-4">
                {mascot ? (
                  <MascotBackdrop />
                ) : (
                  <>
                    <span className={`pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-[#826bff]/30 blur-3xl ${s.glow}`} aria-hidden="true" />
                    <span
                      className={`pointer-events-none absolute -left-24 top-16 h-64 w-64 rounded-full bg-[#ffcc5f]/[0.13] blur-3xl ${s.glow}`}
                      style={{ animationDelay: "-3.5s" }}
                      aria-hidden="true"
                    />
                    <svg className="pointer-events-none absolute left-1/2 top-[40px] -translate-x-1/2 text-white/[0.06]" width="560" height="560" viewBox="0 0 560 560" fill="none" aria-hidden="true">
                      {[80, 140, 200, 260].map((r) => (
                        <circle key={r} cx="280" cy="280" r={r} stroke="currentColor" />
                      ))}
                    </svg>
                  </>
                )}

                <div className="relative flex items-center justify-between gap-3">
                  {model.heat ? (
                    // Trending (a red flame) or Rising (a yellow arrow), by the vote count.
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1 text-[12.5px] font-semibold text-white/90 ring-1 ring-white/10"
                      data-welcome-heat={model.heat}
                    >
                      {model.heat === "trending" ? (
                        <Flame className="h-3.5 w-3.5 fill-current text-[#ef4444]" aria-hidden="true" />
                      ) : (
                        <TrendingUp className="h-3.5 w-3.5 text-[#ffcc5f]" strokeWidth={2.5} aria-hidden="true" />
                      )}
                      {model.heat === "trending" ? "Trending" : "Rising"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-white/[0.06] px-3 py-1 text-[12.5px] font-semibold text-white/75 ring-1 ring-white/10">
                      {model.openLabel}
                    </span>
                  )}
                  <DialogPrimitive.Close
                    aria-label="Close"
                    className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-white/15 text-white/70 transition hover:border-white/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </DialogPrimitive.Close>
                </div>

                {mascot ? (
                  /*
                   * Phone: his line beside him, the title under both. Laptop: his line and the
                   * title stacked on the left, DJ the Zeitgeist on the right beside them.
                   */
                  <div className="relative mt-2 grid grid-cols-[minmax(0,1fr)_148px] items-center gap-x-3 [grid-template-areas:'bubble_dj'_'text_text'] sm:grid-cols-[minmax(0,1fr)_236px] sm:grid-rows-[auto_1fr] sm:items-start sm:gap-x-6 sm:[grid-template-areas:'bubble_dj'_'text_dj']">
                    <div className="[grid-area:bubble] sm:pt-5">
                      <MascotBubble line={model.mascotLine} animate={animate} />
                    </div>
                    <div className="[grid-area:dj]">
                      <MascotScene person={personMark} show={showMark} animate={animate} />
                    </div>
                    <motion.div {...textEntrance} className="mt-4 [grid-area:text]">
                      {inviterLine}
                      {titleNode}
                      {description}
                    </motion.div>
                  </div>
                ) : (
                  <>
                    <div className="relative mt-2 flex items-center justify-center gap-4 sm:gap-6">
                      <PairMark mark={personMark} kind="person" delay={0.08} animate={animate} />
                      <ChevronsRight className={`h-8 w-8 flex-none text-[#ffcc5f] ${s.chevrons}`} strokeWidth={2.5} aria-hidden="true" />
                      <PairMark mark={showMark} kind="show" delay={0.18} animate={animate} />
                    </div>
                    <motion.div {...textEntrance} className="relative mt-4">
                      {inviterLine}
                      {titleNode}
                      {description}
                    </motion.div>
                  </>
                )}

                {model.stats.length > 0 && (
                  <div className={`relative mt-4 grid gap-2 sm:gap-2.5 ${statGrid.className}`} style={statGrid.style}>
                    {model.stats.map((stat) => (
                      <StatTile key={stat.key} stat={stat} animate={animate} goalPct={model.goalPct} onVote={() => run("vote")} />
                    ))}
                  </div>
                )}
              </div>

              {/* ── What is happening ──────────────────────────────────── */}
              {model.chips.length > 0 && (
                <section aria-label="Recent activity" className="border-t border-white/[0.07] py-2.5">
                  <div className={`${s.marqueeRow} ${s.fadeEdges} overflow-hidden`}>
                    <div className={s.marquee} style={{ ["--welcome-marquee-duration" as string]: marqueeDuration } as React.CSSProperties}>
                      {[0, 1].map((copy) => (
                        <ul key={copy} className="flex flex-none gap-2 pr-2" aria-hidden={copy === 1 ? true : undefined}>
                          {loop.map((c, i) => (
                            <li key={`${copy}-${i}-${c.id}`} className="flex flex-none items-center gap-2 rounded-full bg-white/[0.05] py-1 pl-1 pr-3 ring-1 ring-white/10">
                              <HexagonVoterAvatar
                                src={c.avatarUrl}
                                alt=""
                                initials={getInitials(c.name)}
                                size="xs"
                                variant={c.kind === "boost" ? "blue" : c.kind === "pledge" ? "gold" : "teal"}
                              />
                              <span className="whitespace-nowrap text-[13px] text-white/85">
                                <span className="font-semibold text-white">{c.name}</span> {c.verb}
                              </span>
                              <span className="whitespace-nowrap text-[12px] text-white/40">{c.ago}</span>
                            </li>
                          ))}
                        </ul>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* ── What you can do ─────────────────────────────────────── */}
              <section aria-labelledby="welcome-acts-title" className="border-t border-white/[0.07] px-5 pb-5 pt-3.5 sm:px-8">
                <h3 id="welcome-acts-title" className="font-author text-[18px] font-semibold tracking-[-0.01em]">
                  Here&rsquo;s how you can make an impact
                </h3>
                <ul className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                  {model.acts.map((act, i) => {
                    const style = ACT_STYLE[act.id];
                    const spanTwo = model.acts.length % 2 === 1 && i === model.acts.length - 1;
                    return (
                      <motion.li
                        key={act.id}
                        className={spanTwo ? "sm:col-span-2" : undefined}
                        initial={animate ? { opacity: 0, y: 12 } : false}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: 0.35 + i * 0.06, ease: [0.2, 0, 0, 1] }}
                      >
                        <button
                          type="button"
                          onClick={() => run(act.id)}
                          className={`group flex h-full w-full items-center gap-3 rounded-2xl bg-white/[0.04] p-3 text-left ring-1 ring-white/10 transition duration-200 hover:-translate-y-0.5 hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f] ${style.ring}`}
                          data-welcome-act={act.id}
                        >
                          <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl shadow-[0_6px_16px_-6px_rgba(0,0,0,0.6)] ${style.tint}`}>
                            {style.icon}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-semibold text-white">{act.title}</span>
                            <span className="mt-0.5 block text-[13px] leading-snug text-white/60" data-welcome-act-why>
                              {act.why}
                            </span>
                          </span>
                        </button>
                      </motion.li>
                    );
                  })}
                </ul>
              </section>
            </div>

            {/* ── The way out: the acts above already carry the main action ── */}
            <div className="flex flex-none justify-center border-t border-white/10 bg-black/30 px-5 py-2 sm:px-8">
              <button type="button" onClick={explore} className="h-11 flex-none rounded-full px-4 text-[14px] font-semibold text-white/70 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
                Look around first
              </button>
            </div>
          </motion.div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
