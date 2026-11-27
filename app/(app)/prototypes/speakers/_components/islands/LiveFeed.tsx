"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronUp, CircleDollarSign, MessageCircle, Share2, Star, type LucideIcon } from "lucide-react";
import type { LiveLine } from "../../_lib/derive";
import { formatUsd, relativeMinutes } from "../../_lib/format";
import type { LiveKind } from "../../_lib/schema";
import s from "../endgame.module.css";

/** How many lines show at once. */
const VISIBLE = 7;
/** The gaps between arrivals, cycled, so the feed never ticks like a metronome. */
const CADENCE_MS = [4200, 5600, 3800, 6400] as const;
/** How often the relative times move on. */
const CLOCK_MS = 30_000;

const ICON: Record<LiveKind, LucideIcon> = {
  vote: ChevronUp,
  pledge: CircleDollarSign,
  question: MessageCircle,
  share: Share2,
  follow: Star,
};

type Row = { key: string; line: LiveLine; arrivedAt: number | null };

function Sentence({ line, speaker }: { line: LiveLine; speaker: string }) {
  const fan = <b className={s.liveName}>{line.fan}</b>;
  const show = line.show ? <b className={s.liveName}>{line.show}</b> : null;
  switch (line.kind) {
    case "vote":
      return (
        <>
          {fan} voted for {speaker}
          {show ? <> on {show}</> : null}
        </>
      );
    case "pledge":
      return (
        <>
          {fan} pledged {formatUsd(line.amountUsd ?? 0)} to bring {speaker}
          {show ? <> to {show}</> : null}
        </>
      );
    case "question":
      return (
        <>
          {fan} asked: &ldquo;{line.text}&rdquo;
        </>
      );
    case "share":
      return (
        <>
          {fan} shared {speaker}&rsquo;s page
        </>
      );
    case "follow":
      return (
        <>
          {fan} started following {speaker}
        </>
      );
  }
}

/**
 * The live feed (spec §5), the page's only continuous motion below the hero. The first render
 * prints each line's fixed minutesAgo, so the server and the client agree; after mount the
 * queued lines arrive on a varied cadence, each once, and only while the list is on screen in a
 * visible tab, so a visitor who scrolls down to it still sees them come in. Once the queue is
 * spent the feed holds and only the times move on: it never replays a line. Under reduced motion
 * nothing arrives. Every event is mock, covered by the Prototype mark.
 */
export function LiveFeed({ lines, speaker }: { lines: LiveLine[]; speaker: string }) {
  const [rows, setRows] = useState<Row[]>(() =>
    lines.slice(0, VISIBLE).map((line) => ({ key: `${line.id}:0`, line, arrivedAt: null })),
  );
  // Null until the first tick or arrival, so nothing before then can differ from the server's text.
  const [clock, setClock] = useState<{ start: number; now: number } | null>(null);
  // Arrivals ever, outside the effect: a restart (a fresh lines array) keeps counting, so a row key never repeats.
  const arrivals = useRef(0);
  // The next queued line, outside the effect for the same reason: a restart resumes the queue rather than replaying it.
  const queued = useRef(VISIBLE);
  // On screen until an observer says otherwise, so a browser without one still moves.
  const onScreen = useRef(true);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = list.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      onScreen.current = entry.isIntersecting;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const start = Date.now();
    const tick = setInterval(() => setClock({ start, now: Date.now() }), CLOCK_MS);
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (lines.length > VISIBLE && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const arrive = () => {
        // Every line has been shown once: hold, and let only the times move on.
        if (queued.current >= lines.length) return;
        if (!document.hidden && onScreen.current) {
          arrivals.current += 1;
          const line = lines[queued.current];
          queued.current += 1;
          const now = Date.now();
          const key = `${line.id}:${arrivals.current}`;
          setRows((current) => [{ key, line, arrivedAt: now }, ...current].slice(0, VISIBLE));
          setClock({ start, now });
        }
        timer = setTimeout(arrive, CADENCE_MS[arrivals.current % CADENCE_MS.length]);
      };
      timer = setTimeout(arrive, CADENCE_MS[0]);
    }
    return () => {
      clearInterval(tick);
      clearTimeout(timer);
    };
  }, [lines]);

  return (
    <ol ref={list} className={s.liveList} aria-label="Live activity">
      {rows.map(({ key, line, arrivedAt }) => {
        const Icon = ICON[line.kind];
        const minutes = !clock
          ? line.minutesAgo
          : arrivedAt !== null
            ? Math.floor((clock.now - arrivedAt) / 60_000)
            : line.minutesAgo + Math.floor((clock.now - clock.start) / 60_000);
        return (
          <li key={key} className={arrivedAt !== null ? `${s.liveRow} ${s.liveIn}` : s.liveRow} data-live-key={key} data-kind={line.kind}>
            <span className={s.liveIcon} aria-hidden>
              <Icon className="h-4 w-4" />
            </span>
            <p className={s.liveText}>
              <Sentence line={line} speaker={speaker} />
            </p>
            <span className={s.liveWhen}>{relativeMinutes(minutes)}</span>
          </li>
        );
      })}
    </ol>
  );
}
