"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
import { cn } from "@/utils/utils";
import { ONBOARDING_STEPS, WELCOME_LINE, WELCOME_QUESTION } from "./copy";
import { Mark, STRIP, type MarkItem } from "./marks";
import styles from "./onboarding.module.css";

/**
 * Onboarding's building blocks, shared by the flow (`OnboardingFlow`) and the get-started page (`/start`):
 * the buttons and field, the step progress, the check on a picked tile, the welcome's marks (the
 * constellation on wide screens, a fan of marks above the heading below that) and the welcome itself.
 * Everything here is drawn on the overlay's dark field (`ONBOARDING_BG`).
 */

/** The overlay's field, also `/start`'s page. */
export const ONBOARDING_BG = "#09090b";

/** The welcome's three steps wear these from there on: 01 podcasts, 02 guests, 03 vote. */
export const STEP_TONES = { violet: "text-[#a594ff]", gold: "text-dld-gold2", teal: "text-[#5eead4]" } as const;
const STEP_BARS = { violet: "bg-[#a594ff]", gold: "bg-dld-gold2", teal: "bg-[#5eead4]" } as const;
export type StepTone = keyof typeof STEP_TONES;
const TONES_IN_ORDER: StepTone[] = ["violet", "gold", "teal"];

const FOCUS_RING = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a594ff]";
/** Material easing, for everything that moves in onboarding. */
export const EASE_OUT: [number, number, number, number] = [0.2, 0, 0, 1];

// ─── Controls ────────────────────────────────────────────────────────────────

export function PrimaryButton({ children, disabled, className, type = "button", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled}
      className={cn(
        "relative inline-flex h-12 select-none items-center justify-center gap-1.5 rounded-xl px-6 text-[15px] font-semibold",
        "transition-[transform,background-color,box-shadow,color] duration-150 ease-out",
        FOCUS_RING,
        disabled
          ? "cursor-not-allowed bg-white/[0.08] text-white/35"
          : "bg-dld-violet text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_28px_-10px_rgba(130,107,255,0.85)] hover:bg-[#8f7bff] active:scale-[0.96]",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** A text button with a full-size tap target: Skip, Back, the podcaster door. */
export function QuietButton({ className, type = "button", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      type={type}
      className={cn(
        "inline-flex min-h-11 select-none items-center justify-center gap-1.5 rounded-xl px-4 text-[15px] font-medium text-white/55",
        "transition-[color,background-color,transform] duration-150 hover:text-white active:scale-[0.96] disabled:opacity-50",
        FOCUS_RING,
        className,
      )}
    />
  );
}

/** A round 44px icon button: back, close. */
export function IconButton({ className, type = "button", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      type={type}
      className={cn(
        "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white/70",
        "shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] transition-[background-color,color,transform] duration-150",
        "hover:bg-white/[0.1] hover:text-white active:scale-[0.96]",
        FOCUS_RING,
        className,
      )}
    />
  );
}

/** The one text field: 16px type, so a phone does not zoom in on focus. */
export const GlassInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function GlassInput(
  { className, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      {...props}
      className={cn(
        "h-12 w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 text-base text-white placeholder:text-white/35",
        "transition-[border-color,background-color,box-shadow] duration-150",
        "focus:border-[#826bff] focus:bg-white/[0.07] focus:shadow-[0_0_0_4px_rgba(130,107,255,0.2)] focus:outline-none",
        "disabled:opacity-60",
        className,
      )}
    />
  );
});

/** The check on a picked tile. Pops in (scale, opacity, blur); nothing moves under reduced motion. */
export function CheckBadge({ show, className }: { show: boolean; className?: string }) {
  const reduce = useReducedMotion();
  const hidden = reduce ? { opacity: 0 } : { opacity: 0, scale: 0.25, filter: "blur(4px)" };
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.span
          key="check"
          initial={hidden}
          animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={hidden}
          transition={{ type: "spring", duration: 0.3, bounce: 0 }}
          className={cn(
            "pointer-events-none absolute z-10 flex h-7 w-7 items-center justify-center rounded-full bg-dld-violet text-white",
            "shadow-[0_0_0_3px_#09090b,0_8px_20px_-6px_rgba(130,107,255,0.9)]",
            className,
          )}
          aria-hidden
        >
          <Check className="h-4 w-4" strokeWidth={3} />
        </motion.span>
      )}
    </AnimatePresence>
  );
}

// ─── Progress and headings ───────────────────────────────────────────────────

/**
 * Where the fan is in the three steps the welcome promised; 0 is the name step, before them. The favorites
 * pickers alone (`total` 2) show just their two.
 */
export function StepProgress({ current, total = 3, className }: { current: 0 | 1 | 2 | 3; total?: 2 | 3; className?: string }) {
  return (
    <div className={cn("flex items-center gap-1.5", className)} data-onboarding-progress={current}>
      <span className="sr-only">{current ? `Step ${current} of ${total}` : "Before the three steps"}</span>
      {TONES_IN_ORDER.slice(0, total).map((tone, i) => (
        <span key={tone} aria-hidden className="h-1 w-8 overflow-hidden rounded-full bg-white/[0.1] sm:w-10">
          <span
            className={cn(
              "block h-full w-full origin-left rounded-full transition-transform duration-500 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none",
              STEP_BARS[tone],
              i < current ? "scale-x-100" : "scale-x-0",
            )}
          />
        </span>
      ))}
    </div>
  );
}

/** A step's number (in its tone), heading and line. */
export function StepHeading({
  number,
  tone,
  title,
  line,
}: {
  number?: string;
  tone?: StepTone;
  title: React.ReactNode;
  line?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center">
      {number && tone && (
        <span className={cn("mb-3 text-sm font-semibold tabular-nums tracking-wide", STEP_TONES[tone])} aria-hidden>
          {number}
        </span>
      )}
      <h1 className="max-w-[18ch] text-balance font-author text-[30px] font-semibold leading-[1.08] tracking-[-0.025em] text-white sm:max-w-[20ch] sm:text-[40px] md:text-[44px]">
        {title}
      </h1>
      {line && (
        <p className="mt-3 max-w-[46ch] text-pretty text-[15px] leading-relaxed text-white/60 sm:mt-4 sm:text-[17px]">
          {line}
        </p>
      )}
    </div>
  );
}

/** The welcome's three numbered lines: why the fan is about to pick favorites. */
export function OnboardingSteps({ className }: { className?: string }) {
  return (
    <ol
      className={cn(
        "w-full divide-y divide-white/[0.06] overflow-hidden rounded-2xl bg-white/[0.03] text-left shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]",
        className,
      )}
      data-onboarding-steps
    >
      {ONBOARDING_STEPS.map((step) => (
        <li key={step.n} className="flex items-center gap-4 px-4 py-3.5 sm:px-5 sm:py-4 [@media(max-height:700px)]:py-2.5">
          <span className={cn("w-6 shrink-0 text-[13px] font-semibold tabular-nums", STEP_TONES[step.tone])}>{step.n}</span>
          <span className="text-pretty text-[15px] leading-snug text-white/85">{step.text}</span>
        </li>
      ))}
    </ol>
  );
}

/** One piece of the welcome, rising into place after the one before it (a CSS keyframe, so it runs at first paint). */
export function Reveal({ delay = 0, className, children }: { delay?: number; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn(styles.rise, className)} style={{ animationDelay: `${delay}s` }}>
      {children}
    </div>
  );
}

/**
 * The welcome, on the overlay and on `/start`: the greeting, the question, why we ask (`line`), the three
 * steps, then the page's own action (`children`). `greeting` null holds the line at its height (the name
 * is not known yet), so nothing moves when it arrives.
 */
export function WelcomeHero({
  greeting,
  line = WELCOME_LINE,
  children,
}: {
  greeting: string | null;
  line?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex w-full flex-col items-center text-center">
      {/* A short phone (an SE) gets a smaller fan and tighter gaps, so the action still fits the first screen. */}
      <MarkStrip className="mb-7 xl:hidden [@media(max-height:700px)]:mb-4 [@media(max-height:700px)]:[zoom:0.75]" />
      <Reveal delay={0.05}>
        <p
          className="min-h-[1.75rem] text-lg font-medium tracking-[-0.01em] text-dld-gold2 sm:text-xl"
          aria-hidden={greeting ? undefined : true}
          data-start-greeting
        >
          {greeting}
        </p>
      </Reveal>
      <Reveal delay={0.12}>
        <h1 className="mt-2 max-w-[16ch] text-balance font-author text-[34px] font-semibold leading-[1.04] tracking-[-0.03em] text-white sm:text-5xl md:text-[56px] [@media(max-height:700px)]:text-[30px]">
          {WELCOME_QUESTION.lead} <span className="text-white/45">{WELCOME_QUESTION.rest}</span>
        </h1>
      </Reveal>
      <Reveal delay={0.2}>
        <p className="mx-auto mt-4 max-w-[44ch] text-pretty text-[15px] leading-relaxed text-white/60 sm:mt-5 sm:text-[17px]">{line}</p>
      </Reveal>
      <Reveal delay={0.28} className="mt-7 w-full sm:mt-8 [@media(max-height:700px)]:mt-5">
        <OnboardingSteps />
      </Reveal>
      {children}
    </div>
  );
}

// ─── The welcome's marks ─────────────────────────────────────────────────────

/** Below wide screens: the fan of speakers and shows above the welcome's heading, popping in from the middle. */
export function MarkStrip({ className }: { className?: string }) {
  const middle = (STRIP.length - 1) / 2;
  return (
    <div className={cn("flex items-center justify-center", className)} aria-hidden data-onboarding-marks>
      {STRIP.map(({ item, size }, i) => (
        <div
          key={item.src}
          className={cn("relative", styles.pop)}
          style={{ marginLeft: i ? -10 : 0, zIndex: 10 - Math.abs(middle - i), animationDelay: `${Math.abs(middle - i) * 0.07}s` }}
        >
          <Mark item={item} size={size} />
        </div>
      ))}
    </div>
  );
}

const WELCOME_ITEMS: MarkItem[] = [
  { src: "/faces/sam_altman.jpg", name: "Sam Altman", kind: "speaker" },
  { src: "/podcasts/the_joe_rogan_experience.webp", name: "Joe Rogan Experience", kind: "podcast" },
  { src: "/faces/obama.jpg", name: "Obama", kind: "speaker" },
  { src: "/podcasts/lex_fridman_podcast.webp", name: "Lex Fridman Podcast", kind: "podcast" },
  { src: "/faces/vitalik.jpg", name: "Vitalik", kind: "speaker" },
  { src: "/podcasts/all_in.jpg", name: "All-In Podcast", kind: "podcast" },
  { src: "/faces/beyonce.jpg", name: "Beyonce", kind: "speaker" },
  { src: "/podcasts/huberman_lab.jpg", name: "Huberman Lab", kind: "podcast" },
  { src: "/faces/lebron.jpeg", name: "LeBron", kind: "speaker" },
  { src: "/podcasts/smartless.webp", name: "SmartLess", kind: "podcast" },
  { src: "/faces/jordan_peterson.jpg", name: "Jordan Peterson", kind: "speaker" },
  { src: "/podcasts/call_her_daddy.jpg", name: "Call Her Daddy", kind: "podcast" },
  { src: "/faces/mark_cuban.jpg", name: "Mark Cuban", kind: "speaker" },
  { src: "/podcasts/bankless.png", name: "Bankless", kind: "podcast" },
  { src: "/faces/aoc.jpg", name: "AOC", kind: "speaker" },
  { src: "/faces/greta.jpg", name: "Greta", kind: "speaker" },
  { src: "/faces/neil.JPG", name: "Neil deGrasse Tyson", kind: "speaker" },
  { src: "/faces/drake.PNG", name: "Drake", kind: "speaker" },
];

/**
 * Where each mark sits, in percent of the field: two loose columns in each gutter, clear of the
 * centered column the welcome reads in (it is only drawn from 1280px up, where the gutters are wide).
 */
const CONSTELLATION: { x: number; y: number; size: number }[] = [
  { x: 13, y: 10, size: 60 },
  { x: 23, y: 21, size: 56 },
  { x: 8, y: 31, size: 50 },
  { x: 20, y: 41, size: 60 },
  { x: 10, y: 52, size: 48 },
  { x: 23, y: 62, size: 56 },
  { x: 9, y: 72, size: 52 },
  { x: 20, y: 82, size: 50 },
  { x: 87, y: 10, size: 56 },
  { x: 77, y: 20, size: 52 },
  { x: 92, y: 30, size: 48 },
  { x: 80, y: 40, size: 60 },
  { x: 90, y: 51, size: 52 },
  { x: 77, y: 61, size: 50 },
  { x: 89, y: 71, size: 56 },
  { x: 79, y: 82, size: 48 },
  { x: 11, y: 92, size: 44 },
  { x: 91, y: 91, size: 46 },
];

/** Each speaker points at the show beside it: the nomination the field is made of. */
const LINKS: [number, number][] = [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11], [12, 13]];

const REPEL_RADIUS = 120;
const REPEL_STRENGTH = 800;
const PHYSICS_DAMPING = 0.92;
const RETURN_STIFFNESS = 0.015;

/**
 * Wide screens: speakers and shows drifting in the gutters, linked speaker to show, shying away from the
 * pointer. Positions are written to the DOM from one animation frame loop (no re-renders); under reduced
 * motion they are placed once and stay.
 */
export function FloatingAvatars() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mouseRef = useRef({ x: -9999, y: -9999 });
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  const items = useMemo(
    () =>
      WELCOME_ITEMS.map((item, i) => ({
        item,
        ...CONSTELLATION[i],
        delay: 0.15 + i * 0.06,
        ampX: 5 + (i % 4) * 2,
        ampY: 5 + (i % 3) * 3,
        speed: 0.7 + (i % 3) * 0.2,
        phase: (i / WELCOME_ITEMS.length) * Math.PI * 2,
      })),
    [],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (still) {
      itemRefs.current.forEach((node) => {
        if (!node) return;
        node.style.opacity = "0.75";
        node.style.transform = "translate(-50%, -50%)";
      });
      return;
    }

    const phys = items.map(() => ({ vx: 0, vy: 0, dx: 0, dy: 0, entered: false }));
    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      mouseRef.current = { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onLeave = () => {
      mouseRef.current = { x: -9999, y: -9999 };
    };
    window.addEventListener("mousemove", onMove);
    document.addEventListener("mouseleave", onLeave);

    let raf = 0;
    let start = 0;
    const tick = (ts: number) => {
      if (!start) start = ts;
      const t = (ts - start) * 0.001;
      const rect = el.getBoundingClientRect();
      const mouse = mouseRef.current;
      for (let i = 0; i < items.length; i++) {
        const node = itemRefs.current[i];
        if (!node) continue;
        const it = items[i];
        const p = phys[i];
        if (!p.entered) {
          if (t < it.delay) continue;
          const prog = Math.min((t - it.delay) / 0.6, 1);
          const ease = 1 - (1 - prog) ** 3;
          node.style.opacity = String(0.75 * ease);
          node.style.transform = `translate(-50%, -50%) scale(${0.6 + 0.4 * ease})`;
          if (prog < 1) continue;
          p.entered = true;
        }
        const fx = Math.sin(t * it.speed + it.phase) * it.ampX;
        const fy = Math.cos(t * it.speed * 0.77 + it.phase) * it.ampY;
        const wx = it.x * 0.01 * rect.width + fx + p.dx;
        const wy = it.y * 0.01 * rect.height + fy + p.dy;
        const ddx = wx - mouse.x;
        const ddy = wy - mouse.y;
        const dist = Math.sqrt(ddx * ddx + ddy * ddy);
        if (dist < REPEL_RADIUS && dist > 0.1) {
          const f = (REPEL_RADIUS - dist) / REPEL_RADIUS;
          const s = REPEL_STRENGTH * f * f * 0.016;
          p.vx += (ddx / dist) * s;
          p.vy += (ddy / dist) * s;
        }
        p.vx = (p.vx - p.dx * RETURN_STIFFNESS) * PHYSICS_DAMPING;
        p.vy = (p.vy - p.dy * RETURN_STIFFNESS) * PHYSICS_DAMPING;
        p.dx += p.vx * 0.016;
        p.dy += p.vy * 0.016;
        node.style.transform = `translate(calc(-50% + ${fx + p.dx}px), calc(-50% + ${fy + p.dy}px))`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseleave", onLeave);
    };
  }, [items]);

  return (
    <div ref={containerRef} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden data-onboarding-constellation>
      <svg className="absolute inset-0 h-full w-full">
        <defs>
          <marker id="onb-link-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill="rgba(167,139,250,0.5)" />
          </marker>
        </defs>
        {LINKS.map(([a, b], i) => (
          <line
            key={i}
            x1={`${items[a].x}%`}
            y1={`${items[a].y}%`}
            x2={`${items[b].x}%`}
            y2={`${items[b].y}%`}
            stroke="rgba(167,139,250,0.28)"
            strokeWidth="1"
            strokeDasharray="4 5"
            markerEnd="url(#onb-link-arrow)"
            className="animate-pulse motion-reduce:animate-none"
            style={{ animationDelay: `${i * 0.35}s`, animationDuration: "2.6s" }}
          />
        ))}
      </svg>
      {items.map((it, i) => (
        <div
          key={it.item.src}
          ref={(node) => {
            itemRefs.current[i] = node;
          }}
          className="absolute"
          style={{ left: `${it.x}%`, top: `${it.y}%`, opacity: 0, transform: "translate(-50%, -50%) scale(0.6)", willChange: "transform, opacity" }}
        >
          <Mark item={it.item} size={it.size} />
        </div>
      ))}
    </div>
  );
}

/** The field's light: a violet glow from the top, dark everywhere else. */
export function Ambient() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 bg-[radial-gradient(75%_50%_at_50%_-8%,rgba(130,107,255,0.18),transparent_70%),radial-gradient(45%_30%_at_50%_108%,rgba(255,204,95,0.07),transparent_70%)]"
    />
  );
}
