"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight, ChevronsRight, Copy, X } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { motion, useReducedMotion } from "framer-motion";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { useShare } from "@/hooks/useShare";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import {
  buildChampionActions,
  countableChampionActions,
  doneChampionActions,
  nextChampionAction,
  type ChampionActionId,
} from "@/lib/nomination/championHubLogic";
import type { ChampionHubData } from "../../../_lib/championHub";
import { actFor, actionCopy, championShareSpec, formatCount, milestonePct } from "../../champion/championCopy";
import { ACT_TINTS, PairMark, proxied, type WelcomeMark } from "@/app/_shared/welcome/welcomeMarks";
import welcomeStyles from "@/app/_shared/welcome/welcome.module.css";
import type { DialogProps } from "../ActionHost";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";

/**
 * THE CHAMPION HUB MODAL — the App Router copy of `ChampionHubModal`
 * (`components/nomination/ChampionHub.tsx`: same markup, classes and copy),
 * opened by the rail card and the progress banner with the page's
 * `ChampionHubData` as `data-hub`, and `data-surface` naming the entry point
 * for `nominations_v1:champion_hub_open`.
 *
 * Built on the welcome modal's classic design (2026-09-29): the dark glass
 * sheet, the guest and the show large with the gold chevrons between them
 * (`PairMark` and `ACT_TINTS` from the shared welcome marks, so the two cannot
 * drift), a row of numbers, the acts as tiles, and one gold call at the foot
 * for the fan's next step (`nextChampionAction`).
 *
 * Every act is the page's own: a nominate-flow entry or a scroll to a section
 * (the page's in-page anchor handling).
 *
 * Close first, act second: each act opens another takeover or scrolls the page,
 * and both misbehave under an open Radix dialog (focus trap, scroll lock). The
 * act waits out the exit animation, and focus is not handed back to the trigger
 * (focusing a button at the top of the page cancels a smooth scroll under way).
 */

const EXIT_MS = 200;
const ACT_AFTER_MS = 260;

function parseHub(raw: string | undefined): ChampionHubData | null {
  try {
    return raw ? (JSON.parse(raw) as ChampionHubData) : null;
  } catch {
    return null;
  }
}

/** Scroll to a section the way the page's own anchors do (`PageEffects` handles `a[href^='#']`). */
function scrollToSection(id: string) {
  const a = document.createElement("a");
  a.href = `#${id}`;
  a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function ChampionHubDialog({ data: attrs, ctx, onClose }: DialogProps) {
  const data = useMemo(() => parseHub(attrs.hub), [attrs.hub]);
  if (!data) return null;
  return <ChampionHubModal data={data} surface={attrs.surface} flowHrefs={ctx.flowHrefs} onClose={onClose} />;
}

/** Each act's family in the modal: the welcome modal's gradient tints, by what the act is. */
const MODAL_TINT: Record<ChampionActionId, keyof typeof ACT_TINTS> = {
  vote: "violet",
  share: "sky",
  voice: "gold",
  question: "emerald",
  highlight: "violet",
  boost: "sky",
  pledge: "gold",
  card: "violet",
};

/** The gold call at the foot of the modal, for the ONE next step (nextChampionAction). */
const NEXT_CALL: Partial<Record<ChampionActionId, string>> = {
  vote: "Vote now",
  voice: "Add your reason",
  share: "Share your link",
};

function ChampionHubModal({
  data,
  surface,
  flowHrefs,
  onClose,
}: {
  data: ChampionHubData;
  surface: string | undefined;
  flowHrefs: DialogProps["ctx"]["flowHrefs"];
  onClose: () => void;
}) {
  const [open, setOpen] = useState(true);
  const reduce = useReducedMotion() ?? false;
  const animate = !reduce;
  const panelRef = useRef<HTMLDivElement>(null);
  const actions = useMemo(() => buildChampionActions(data.actionInput), [data.actionInput]);
  const countable = countableChampionActions(actions);
  const done = doneChampionActions(actions);
  const next = nextChampionAction(actions);
  const spec = useMemo(() => championShareSpec(data), [data]);
  const { share, copied } = useShare({ target: spec.target, surface: spec.surface, url: spec.url, text: spec.text });
  const hasVoted = data.actionInput.hasVoted;
  const podcastName = data.podcast.name || "this podcast";
  const tiles = actions.filter((a) => a.id !== "share");
  const shareCopy = actionCopy("share", data);
  const pct = milestonePct(data);

  const personMark = useMemo<WelcomeMark>(
    () => ({ name: data.speakerName, src: proxied(data.speakerImageUrl ?? null, true) }),
    [data.speakerName, data.speakerImageUrl],
  );
  const showMark = useMemo<WelcomeMark>(
    () => ({ name: podcastName, src: proxied(data.podcast.image_url ?? null) }),
    [podcastName, data.podcast.image_url],
  );

  // Opens the Hub and records which entry point did it (once, even under Strict Mode).
  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;
    captureEvent(ANALYTICS_EVENTS.nominations.championHubOpen, {
      surface: surface === "progress_banner" ? "progress_banner" : "rail_card",
      podcast_id: data.podcast.id,
    });
  }, [surface, data.podcast.id]);

  const close = useCallback(() => {
    setOpen(false);
    window.setTimeout(onClose, EXIT_MS);
  }, [onClose]);

  const actedRef = useRef(false);
  /** A scroll act: close first, then scroll the page under it (an open dialog holds the scroll). */
  const run = (id: ChampionActionId) => {
    const act = actFor(id, data);
    if (!act || act.kind === "flow") return;
    actedRef.current = true;
    close();
    window.setTimeout(() => scrollToSection(act.target), ACT_AFTER_MS);
  };
  /** A flow act leaves the page: its link navigates (the shell's pending bar shows) while the Hub closes. */
  const leave = () => {
    actedRef.current = true;
    close();
  };
  /** An act's control, with the act's own classes: a link into the flow, or a button that scrolls. */
  const actControl = (id: ChampionActionId, className: string, children: ReactNode, attrs: Record<string, string> = {}) => {
    const act = actFor(id, data);
    return act?.kind === "flow" ? (
      <SiteLink href={flowHrefs[act.flow]} className={className} onClick={leave} {...attrs}>
        {children}
      </SiteLink>
    ) : (
      <button type="button" onClick={() => run(id)} className={className} {...attrs}>
        {children}
      </button>
    );
  };

  const standing = hasVoted
    ? data.voterNumber > 0
      ? `You're voter #${formatCount(data.voterNumber)}.${
          data.votesSinceYou > 0
            ? ` ${formatCount(data.votesSinceYou)} ${data.votesSinceYou === 1 ? "person has" : "people have"} voted since you.`
            : ""
        } Here is what else moves it.`
      : "You voted. Here is what else moves it."
    : `${formatCount(data.voteCount)} ${data.voteCount === 1 ? "person has" : "people have"} voted. Yours is the next one.`;

  const stats: { key: string; value: string; label: string; accent?: "gold" }[] = [
    { key: "votes", value: formatCount(data.voteCount), label: data.voteCount === 1 ? "vote" : "votes" },
  ];
  if (data.nextMilestone > 0) {
    stats.push({
      key: "goal",
      value: formatCount(data.nextMilestone),
      label: data.votesToMilestone > 0 ? `goal, ${formatCount(data.votesToMilestone)} to go` : "goal",
    });
  }
  if (hasVoted && data.voterNumber > 0) {
    stats.push({ key: "spot", value: `#${formatCount(data.voterNumber)}`, label: "your spot", accent: "gold" });
  }

  const nextLabel = actFor(next, data) ? NEXT_CALL[next] : undefined;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(isOpen) => !isOpen && close()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[110] bg-[#07050d]/70 backdrop-blur-md data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => {
            // Land on the panel itself, so the X wears no focus ring before a key is pressed.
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
          data-champion-hub-modal
        >
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            initial={animate ? { y: 60, opacity: 0, scale: 0.97 } : false}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[32px] border border-white/10 bg-[#0d0a18]/95 text-white shadow-[0_40px_140px_-20px_rgba(130,107,255,0.55)] outline-none backdrop-blur-2xl sm:rounded-[32px]"
          >
            <span className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-gradient-to-r from-transparent via-[#ffcc5f] to-[#826bff]" aria-hidden="true" />
            <span className="mx-auto mt-2.5 block h-1 w-10 flex-none rounded-full bg-white/20 sm:hidden" aria-hidden="true" />

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {/* ── Who, where, and how far along ─────────────────────── */}
              <div className="relative overflow-hidden px-5 pb-4 pt-3 sm:px-8 sm:pt-4">
                <span className={`pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-[#826bff]/30 blur-3xl ${welcomeStyles.glow}`} aria-hidden="true" />
                <span
                  className={`pointer-events-none absolute -left-24 top-16 h-64 w-64 rounded-full bg-[#ffcc5f]/[0.13] blur-3xl ${welcomeStyles.glow}`}
                  style={{ animationDelay: "-3.5s" }}
                  aria-hidden="true"
                />
                <svg className="pointer-events-none absolute left-1/2 top-[40px] -translate-x-1/2 text-white/[0.06]" width="560" height="560" viewBox="0 0 560 560" fill="none" aria-hidden="true">
                  {[80, 140, 200, 260].map((r) => (
                    <circle key={r} cx="280" cy="280" r={r} stroke="currentColor" />
                  ))}
                </svg>

                <div className="relative flex items-center justify-between gap-3">
                  <span className="inline-flex items-center rounded-full bg-white/[0.06] px-3 py-1 text-[12.5px] font-semibold text-[#ffcc5f] ring-1 ring-white/10">
                    Champion Hub
                  </span>
                  <DialogPrimitive.Close
                    aria-label="Close"
                    className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-white/15 text-white/70 transition hover:border-white/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </DialogPrimitive.Close>
                </div>

                <div className="relative mt-2 flex items-center justify-center gap-4 sm:gap-6">
                  <PairMark mark={personMark} kind="person" delay={0.08} animate={animate} />
                  <ChevronsRight className={`h-8 w-8 flex-none text-[#ffcc5f] ${welcomeStyles.chevrons}`} strokeWidth={2.5} aria-hidden="true" />
                  <PairMark mark={showMark} kind="show" delay={0.18} animate={animate} />
                </div>

                <div className="relative mt-4">
                  <DialogPrimitive.Title className="mx-auto max-w-[24ch] text-balance text-center font-author text-[clamp(26px,4.6vw,34px)] font-semibold leading-[1.06] tracking-[-0.025em]">
                    Help get <span className="text-[#ffcc5f]">{data.speakerName}</span> on{" "}
                    <span className="text-[#c4b8ff]">{podcastName}</span>
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Description className="mx-auto mt-2 max-w-[50ch] text-pretty text-center text-[14.5px] leading-relaxed text-white/65">
                    {standing}
                  </DialogPrimitive.Description>
                </div>

                <div
                  className="relative mt-4 grid gap-2 sm:gap-2.5"
                  style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}
                >
                  {stats.map((stat) => (
                    <div
                      key={stat.key}
                      className={`flex flex-col items-center justify-center rounded-2xl px-2 py-2.5 text-center ring-1 sm:px-3 ${
                        stat.accent === "gold"
                          ? "bg-[#ffcc5f]/[0.08] ring-[#ffcc5f]/35"
                          : "bg-white/[0.04] ring-white/10"
                      }`}
                    >
                      <p
                        className={`font-author text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums sm:text-[30px] ${
                          stat.accent === "gold" ? "text-[#ffcc5f]" : "text-white"
                        }`}
                        data-champion-stat={stat.key}
                      >
                        {stat.value}
                      </p>
                      <p className="mt-1 text-[12.5px] leading-tight text-white/55">{stat.label}</p>
                      {stat.key === "votes" && pct > 0 && (
                        <div className="mt-2 h-1.5 w-full max-w-[120px] rounded-full bg-white/10" aria-hidden="true">
                          <div className="h-full rounded-full bg-[#826bff] shadow-[0_0_12px_2px_rgba(130,107,255,0.55)]" style={{ width: `${pct}%` }} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* ── What you can do ─────────────────────────────────────── */}
              <section aria-labelledby="champion-acts-title" className="border-t border-white/[0.07] px-5 pb-5 pt-3.5 sm:px-8">
                <div className="flex items-center justify-between gap-3">
                  <h3 id="champion-acts-title" className="font-author text-[18px] font-semibold tracking-[-0.01em]">
                    Ways to help
                  </h3>
                  <div className="flex items-center gap-2.5">
                    <div className="flex gap-1" aria-hidden="true">
                      {countable.map((a) => (
                        <span key={a.id} className={`h-1.5 w-4 rounded-full ${a.done ? "bg-[#ffcc5f]" : "bg-white/15"}`} />
                      ))}
                    </div>
                    <p className="whitespace-nowrap text-xs font-semibold text-white/70">{`${done.length} of ${countable.length} done`}</p>
                  </div>
                </div>

                {/* Sharing leads: it is the act that brings the next votes. */}
                <div className="mt-2.5 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10">
                  <div className="flex items-center gap-3">
                    <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl shadow-[0_6px_16px_-6px_rgba(0,0,0,0.6)] ${ACT_TINTS.sky.tint}`}>
                      {shareCopy.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold">{shareCopy.title}</span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-white/60" data-champion-why>
                        {shareCopy.why}
                      </span>
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void share("copy_link")}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-b from-[#9d88ff] to-[#6d4fe6] px-3.5 text-[13.5px] font-bold text-white shadow-[0_6px_18px_-6px_rgba(130,107,255,0.9)] transition hover:brightness-110 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    >
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      {copied ? "Copied" : "Copy link"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void share("x")}
                      aria-label="Share on X"
                      className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium text-white ring-1 ring-white/15 transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f]"
                    >
                      <Icon variant="x" className="h-3.5 w-3.5 [&_path]:fill-current" />X
                    </button>
                    <button
                      type="button"
                      onClick={() => void share("reddit")}
                      aria-label="Share on Reddit"
                      className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-medium text-white ring-1 ring-white/15 transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f]"
                    >
                      <Icon variant="reddit" className="h-3.5 w-3.5 text-[#FF4500] [&_path]:fill-current" />
                      Reddit
                    </button>
                    {actControl(
                      "share",
                      "inline-flex h-9 items-center gap-0.5 rounded-full px-2.5 text-[13.5px] font-medium text-[#c4b8ff] transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f]",
                      <>
                        More options
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </>,
                    )}
                  </div>
                </div>

                <ul className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                  {tiles.map((action, i) => {
                    const copy = actionCopy(action.id, data);
                    const doable = !!actFor(action.id, data);
                    const tint = ACT_TINTS[MODAL_TINT[action.id]];
                    // Voting twice is not a thing, so a done vote is a statement, not a button.
                    const inert = action.comingSoon || !doable || (action.id === "vote" && action.done);
                    const spanTwo = tiles.length % 2 === 1 && i === tiles.length - 1;
                    const surface = action.done ? "bg-[#ffcc5f]/[0.06] ring-[#ffcc5f]/40" : "bg-white/[0.04] ring-white/10";
                    // The chip follows the title and wraps under it when the tile is narrow, so a
                    // title never breaks to make room for it.
                    const chip = action.comingSoon ? (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full bg-[#ffcc5f]/15 px-2 py-0.5 text-[11.5px] font-semibold text-[#ffcc5f]">
                        Coming soon
                      </span>
                    ) : action.done ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#ffcc5f]/10 px-2 py-0.5 text-[11.5px] font-semibold text-[#ffcc5f] ring-1 ring-[#ffcc5f]/45">
                        <Check className="h-3 w-3" aria-hidden="true" />
                        {copy.doneLabel ?? "Done"}
                      </span>
                    ) : null;
                    const body = (
                      <>
                        <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl shadow-[0_6px_16px_-6px_rgba(0,0,0,0.6)] ${tint.tint}`}>
                          {copy.icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="whitespace-nowrap text-[15px] font-semibold text-white">{copy.title}</span>
                            {chip}
                          </span>
                          <span className="mt-0.5 block text-[13px] leading-snug text-white/60" data-champion-why>
                            {copy.why}
                          </span>
                        </span>
                      </>
                    );
                    return (
                      <motion.li
                        key={action.id}
                        className={spanTwo ? "sm:col-span-2" : undefined}
                        initial={animate ? { opacity: 0, y: 12 } : false}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: 0.2 + i * 0.05, ease: [0.2, 0, 0, 1] }}
                      >
                        {inert ? (
                          <div className={`flex h-full items-center gap-3 rounded-2xl p-3 ring-1 ${surface}`}>{body}</div>
                        ) : (
                          actControl(
                            action.id,
                            `flex h-full w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 transition duration-200 hover:-translate-y-0.5 hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffcc5f] ${surface} ${tint.ring}`,
                            body,
                            { "data-champion-act": action.id },
                          )
                        )}
                      </motion.li>
                    );
                  })}
                </ul>
              </section>
            </div>

            {/* ── The one call: the fan's next step ─────────────────────── */}
            <div className="flex flex-none flex-col-reverse items-stretch gap-2 border-t border-white/10 bg-black/30 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:gap-3 sm:px-8">
              <DialogPrimitive.Close className="h-11 flex-none rounded-full px-4 text-[14px] font-semibold text-white/70 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
                Back to the page
              </DialogPrimitive.Close>
              {nextLabel && (
                <span className="relative flex-none">
                  <span className={`pointer-events-none absolute -inset-2 rounded-full bg-[#ffcc5f]/35 blur-xl ${welcomeStyles.glow}`} aria-hidden="true" />
                  {actControl(
                    next,
                    "relative flex h-12 w-full items-center justify-center rounded-full bg-gradient-to-b from-[#ffe08a] to-[#ffcc5f] px-7 text-[16px] font-bold text-[#1a1206] shadow-[0_6px_0_0_#7a5516] transition active:translate-y-[4px] active:shadow-[0_2px_0_0_#7a5516] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white",
                    nextLabel,
                    { "data-champion-next": next },
                  )}
                </span>
              )}
            </div>
          </motion.div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
