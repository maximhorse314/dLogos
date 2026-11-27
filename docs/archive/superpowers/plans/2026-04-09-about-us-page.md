# About Us Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a world-class manifesto-style about page at `/about-us` using the existing design system with bespoke SVG illustrations.

**Architecture:** Hybrid approach — `LandingLayout` wraps the page for consistent nav/footer. Bespoke SVG illustrations from the inspiration code are ported into individual React components with colors remapped to design system CSS variables. Shared primitives (`Fade`, `GoldText`, `DotNav`) are extracted for reuse across sections. Animations use pure CSS transitions triggered by IntersectionObserver (no new dependencies).

**Tech Stack:** Next.js Pages Router, TypeScript, TailwindCSS, existing V3 design primitives (`GlassCard`, `GoldRingAvatar`)

**Spec:** `docs/superpowers/specs/2026-04-09-about-us-page-design.md`

---

## File Structure

```
pages/about-us.tsx                           — Page component, LandingLayout wrapper, section composition, scroll state
components/about/
  illustrations/
    HeroVisual.tsx                            — Waveform chaos→harmony SVG
    DecentralizingVisual.tsx                  — Network constellation SVG
    TimelineMural.tsx                         — Horizontal eras strip SVG
    StewardingVisual.tsx                      — Two figures dialogue SVG
    ValuesVisual.tsx                          — Three value icon SVGs
    SystemsVisual.tsx                         — Layered systems diagram SVG
    ZeitgeistDJVisual.tsx                     — Robed DJ wizard SVG
    ClosingVisual.tsx                         — Convergence horizon SVG
  sections/
    AboutHero.tsx                             — Hero section
    DecentralizingSection.tsx                 — Name explanation section
    WhyDialogueSection.tsx                    — Timeline + mural section
    StewardingSection.tsx                     — Dialogos craft section
    MissionVisionValues.tsx                   — Mission, vision, values grid section
    WhatWeBuildSection.tsx                    — Four pillars section
    ZeitgeistDJSection.tsx                    — DJ ethos section
    ClosingSection.tsx                        — CTA + closing visual section
    TeamSection.tsx                           — Founder cards section
  primitives/
    Fade.tsx                                  — useInView hook + fade-up wrapper
    GoldText.tsx                              — Gold gradient text span
    SectionDivider.tsx                        — Purple gradient 1px divider
    DotNav.tsx                                — Sticky dot section navigator
    TimelineCard.tsx                          — Expandable era card
    ValueCard.tsx                             — Hover-lift value card
    PillarBlock.tsx                           — Numbered feature block
```

---

## Color Constants

All SVG illustrations reference these constants. Define them once in each illustration file as needed (no shared constants file — each illustration is self-contained):

```typescript
// SVG-internal colors (no Tailwind token)
const DEEP_PURPLE = "#1E1252";
const ROYAL_PURPLE = "#311C83";
const BRIGHT_PURPLE = "#6450C3";
const SITE_PURPLE_DARK = "#201358";
const SITE_PURPLE_MID = "#36208D";

// Design system colors — used in SVGs via hardcoded hex (matching CSS vars)
const VIOLET = "#826BFF";
const GOLD_START = "#947845";
const GOLD_MID = "#FFCC5F";
const GOLD_END = "#E0C895";
const BLACK = "#000000";
const DARK_GREY = "#1A1A1A";
const WHITE = "#FFFFFF";
```

---

### Task 1: Shared Primitives

**Files:**
- Create: `components/about/primitives/Fade.tsx`
- Create: `components/about/primitives/GoldText.tsx`
- Create: `components/about/primitives/SectionDivider.tsx`
- Create: `components/about/primitives/DotNav.tsx`
- Create: `components/about/primitives/TimelineCard.tsx`
- Create: `components/about/primitives/ValueCard.tsx`
- Create: `components/about/primitives/PillarBlock.tsx`

- [ ] **Step 1: Create Fade.tsx**

```typescript
// components/about/primitives/Fade.tsx
import { useRef, useState, useEffect, ReactNode, CSSProperties } from "react";

function useInView(opts: IntersectionObserverInit = {}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.12, ...opts }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, visible] as const;
}

export { useInView };

interface FadeProps {
  children: ReactNode;
  delay?: number;
  className?: string;
  style?: CSSProperties;
}

export function Fade({ children, delay = 0, className = "", style = {} }: FadeProps) {
  const [ref, visible] = useInView();
  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(28px)",
        transition: `opacity 0.7s ease ${delay}s, transform 0.7s ease ${delay}s`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}
```

- [ ] **Step 2: Create GoldText.tsx**

```typescript
// components/about/primitives/GoldText.tsx
import { ReactNode } from "react";

interface GoldTextProps {
  children: ReactNode;
  className?: string;
}

export function GoldText({ children, className = "" }: GoldTextProps) {
  return (
    <span
      className={`bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent ${className}`}
    >
      {children}
    </span>
  );
}
```

- [ ] **Step 3: Create SectionDivider.tsx**

```typescript
// components/about/primitives/SectionDivider.tsx
export function SectionDivider() {
  return (
    <div className="max-w-[960px] mx-auto px-6">
      <div
        className="h-px"
        style={{
          background: "linear-gradient(90deg, transparent, rgba(130, 107, 255, 0.2), transparent)",
        }}
      />
    </div>
  );
}
```

- [ ] **Step 4: Create DotNav.tsx**

```typescript
// components/about/primitives/DotNav.tsx
import { useCallback } from "react";

const SECTIONS = [
  { id: "hero", label: "Top" },
  { id: "decentralizing", label: "Decentralizing the Logos" },
  { id: "why-dialogue", label: "Why dialogue" },
  { id: "stewarding", label: "Stewarding dialogos" },
  { id: "mission-vision", label: "Mission · Vision · Values" },
  { id: "what-we-build", label: "What we build" },
  { id: "zeitgeist-dj", label: "Zeitgeist DJs" },
  { id: "closing", label: "The stakes" },
];

interface DotNavProps {
  activeSection: string;
}

export function DotNav({ activeSection }: DotNavProps) {
  const scrollTo = useCallback((id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    <nav className="fixed right-6 top-1/2 -translate-y-1/2 z-50 hidden lg:flex flex-col gap-3">
      {SECTIONS.map((s) => (
        <button
          key={s.id}
          onClick={() => scrollTo(s.id)}
          title={s.label}
          className="group relative flex items-center justify-end"
        >
          {/* Tooltip */}
          <span className="absolute right-5 px-2 py-1 rounded text-xs font-mono text-dld-white/70 bg-dld-darkGrey/90 border border-dld-violet/20 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
            {s.label}
          </span>
          {/* Dot */}
          <span
            className={`block w-2 h-2 rounded-full transition-all duration-300 ${
              activeSection === s.id
                ? "bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 scale-125 shadow-[0_0_8px_rgba(255,204,95,0.4)]"
                : "bg-dld-violet/30 hover:bg-dld-violet/60"
            }`}
          />
        </button>
      ))}
    </nav>
  );
}

export { SECTIONS };
```

- [ ] **Step 5: Create TimelineCard.tsx**

```typescript
// components/about/primitives/TimelineCard.tsx
import { useState } from "react";
import { Fade } from "./Fade";
import { GoldText } from "./GoldText";

const VIOLET = "#826BFF";
const DARK_GREY = "#1A1A1A";
const DEEP_PURPLE = "#1E1252";
const SITE_PURPLE_DARK = "#201358";
const SITE_PURPLE_MID = "#36208D";

interface TimelineCardProps {
  era: string;
  insight: string;
  isLast?: boolean;
  delay?: number;
  accentColor?: string | null;
}

export function TimelineCard({ era, insight, isLast = false, delay = 0, accentColor = null }: TimelineCardProps) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Fade delay={delay}>
      <div className="flex items-start gap-5" style={{ marginBottom: isLast ? 0 : 8 }}>
        <div className="flex flex-col items-center flex-shrink-0 pt-[18px]">
          <div
            className="rounded-full transition-all duration-300"
            style={{
              width: expanded ? 14 : 10,
              height: expanded ? 14 : 10,
              background: accentColor || "linear-gradient(135deg, #FFCC5F, #E0C895)",
              boxShadow: expanded
                ? `0 0 16px ${accentColor || "#FFCC5F"}66`
                : `0 0 8px #FFCC5F33`,
            }}
          />
          {!isLast && (
            <div className="w-0.5 flex-grow min-h-[20px] mt-1 bg-dld-violet/[0.13]" />
          )}
        </div>
        <div
          onClick={() => setExpanded(!expanded)}
          className="flex-1 rounded-[14px] p-4 px-5 mb-3 cursor-pointer select-none transition-all duration-300"
          style={{
            background: expanded
              ? `linear-gradient(135deg, ${SITE_PURPLE_DARK}cc, ${SITE_PURPLE_MID}55)`
              : `linear-gradient(135deg, ${DARK_GREY}cc, ${DEEP_PURPLE}44)`,
            border: `1px solid ${expanded ? VIOLET + "44" : VIOLET + "18"}`,
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <GoldText className="font-mono text-xs font-bold tracking-wider uppercase">
              {era}
            </GoldText>
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              className="flex-shrink-0 transition-transform duration-300"
              style={{ transform: expanded ? "rotate(180deg)" : "rotate(0)" }}
            >
              <path d="M4 6l4 4 4-4" stroke={VIOLET} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div
            className="overflow-hidden transition-all duration-400"
            style={{
              maxHeight: expanded ? 400 : 0,
              opacity: expanded ? 1 : 0,
              transition: "max-height 0.4s ease, opacity 0.3s ease 0.05s",
            }}
          >
            <p className="font-dm-sans text-[15px] leading-[1.7] text-dld-white/[0.73] mt-3 mb-0">
              {insight}
            </p>
          </div>
        </div>
      </div>
    </Fade>
  );
}
```

- [ ] **Step 6: Create ValueCard.tsx**

```typescript
// components/about/primitives/ValueCard.tsx
import { useState } from "react";
import { Fade } from "./Fade";

const VIOLET = "#826BFF";
const DARK_GREY = "#1A1A1A";
const DEEP_PURPLE = "#1E1252";
const SITE_PURPLE_DARK = "#201358";
const SITE_PURPLE_MID = "#36208D";

interface ValueCardProps {
  icon: string;
  title: string;
  description: string;
  delay?: number;
}

export function ValueCard({ icon, title, description, delay = 0 }: ValueCardProps) {
  const [hovered, setHovered] = useState(false);
  return (
    <Fade delay={delay}>
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="rounded-2xl p-8 px-7 h-full transition-all duration-300"
        style={{
          background: hovered
            ? `linear-gradient(135deg, ${SITE_PURPLE_DARK}ee, ${SITE_PURPLE_MID}aa)`
            : `linear-gradient(135deg, ${DARK_GREY}, ${DEEP_PURPLE}88)`,
          border: `1px solid ${hovered ? VIOLET + "66" : VIOLET + "22"}`,
          transform: hovered ? "translateY(-6px)" : "translateY(0)",
          boxShadow: hovered ? `0 12px 40px ${VIOLET}18` : "none",
        }}
      >
        <div className="text-[32px] mb-4">{icon}</div>
        <h4 className="font-author text-xl font-bold text-dld-white mb-3 leading-tight">
          {title}
        </h4>
        <p className="font-dm-sans text-[15px] leading-[1.7] text-dld-white/[0.67] m-0">
          {description}
        </p>
      </div>
    </Fade>
  );
}
```

- [ ] **Step 7: Create PillarBlock.tsx**

```typescript
// components/about/primitives/PillarBlock.tsx
import { Fade } from "./Fade";

const VIOLET = "#826BFF";
const BRIGHT_PURPLE = "#6450C3";

interface PillarBlockProps {
  number: string;
  title: string;
  description: string;
  delay?: number;
}

export function PillarBlock({ number, title, description, delay = 0 }: PillarBlockProps) {
  return (
    <Fade delay={delay}>
      <div className="flex gap-5 mb-10">
        <div
          className="flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center font-mono text-lg font-bold text-dld-violet"
          style={{
            background: `linear-gradient(135deg, ${VIOLET}33, ${BRIGHT_PURPLE}22)`,
            border: `1px solid ${VIOLET}44`,
          }}
        >
          {number}
        </div>
        <div>
          <h4 className="font-author text-xl font-bold text-dld-white mb-2 leading-tight">
            {title}
          </h4>
          <p className="font-dm-sans text-[15px] leading-[1.7] text-dld-white/60 m-0 max-w-[520px]">
            {description}
          </p>
        </div>
      </div>
    </Fade>
  );
}
```

- [ ] **Step 8: Verify all primitive files exist**

Run: `ls components/about/primitives/`
Expected: `DotNav.tsx Fade.tsx GoldText.tsx PillarBlock.tsx SectionDivider.tsx TimelineCard.tsx ValueCard.tsx`

- [ ] **Step 9: Commit**

```bash
git add components/about/primitives/
git commit -m "feat(about): add shared primitives for about-us page

Fade, GoldText, SectionDivider, DotNav, TimelineCard, ValueCard, PillarBlock"
```

---

### Task 2: SVG Illustrations (Part 1 — Hero, Decentralizing, Timeline, Stewarding)

**Files:**
- Create: `components/about/illustrations/HeroVisual.tsx`
- Create: `components/about/illustrations/DecentralizingVisual.tsx`
- Create: `components/about/illustrations/TimelineMural.tsx`
- Create: `components/about/illustrations/StewardingVisual.tsx`

- [ ] **Step 1: Create HeroVisual.tsx**

Port the `HeroVisual` from the inspiration code. Key adaptations:
- Add TypeScript types
- Use the `useInView` hook from `../primitives/Fade`
- Use color constants matching design system tokens

```typescript
// components/about/illustrations/HeroVisual.tsx
import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const BRIGHT_PURPLE = "#6450C3";
const GOLD_MID = "#FFCC5F";
const GOLD_END = "#E0C895";
const DEEP_PURPLE = "#1E1252";
const BLACK = "#000000";

export function HeroVisual() {
  const [ref, vis] = useInView();
  return (
    <div
      ref={ref}
      className="max-w-[800px] mx-auto rounded-2xl overflow-hidden relative"
      style={{
        aspectRatio: "21/9",
        background: `linear-gradient(135deg, ${DEEP_PURPLE}, ${BLACK})`,
      }}
    >
      <svg viewBox="0 0 840 360" width="100%" height="100%" className="block">
        <defs>
          <linearGradient id="wg1" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={VIOLET} stopOpacity="0.15" />
            <stop offset="50%" stopColor={VIOLET} stopOpacity="0.6" />
            <stop offset="100%" stopColor={GOLD_MID} stopOpacity="0.8" />
          </linearGradient>
          <linearGradient id="wg2" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={BRIGHT_PURPLE} stopOpacity="0.1" />
            <stop offset="60%" stopColor={VIOLET} stopOpacity="0.4" />
            <stop offset="100%" stopColor={GOLD_END} stopOpacity="0.6" />
          </linearGradient>
          <filter id="glow1"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <filter id="glow2"><feGaussianBlur stdDeviation="8" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {/* Scattered particles left side */}
        {Array.from({ length: 35 }).map((_, i) => {
          const x = 30 + Math.random() * 280;
          const y = 40 + Math.random() * 280;
          const r = 1 + Math.random() * 2.5;
          const o = 0.15 + Math.random() * 0.3;
          const d = 0.5 + Math.random() * 2;
          return <circle key={`p${i}`} cx={x} cy={y} r={r} fill={VIOLET} opacity={vis ? o : 0} style={{ transition: `opacity 1.2s ease ${d}s` }} />;
        })}
        {/* Converging wave lines */}
        {[0, 1, 2, 3, 4, 5, 6, 7].map(i => {
          const yBase = 100 + i * 22;
          const chaosAmp = 30 + i * 8;
          const points: string[] = [];
          for (let x = 0; x <= 840; x += 4) {
            const t = x / 840;
            const chaos = Math.sin(x * 0.02 + i * 1.7) * chaosAmp * (1 - t) * (1 - t);
            const order = Math.sin(x * 0.008 + i * 0.4) * 12 * t;
            const y = yBase + chaos + order + (Math.random() - 0.5) * 8 * (1 - t);
            points.push(`${x},${y.toFixed(1)}`);
          }
          return (
            <polyline
              key={`w${i}`}
              points={points.join(" ")}
              fill="none"
              stroke={`url(#wg${i % 2 === 0 ? 1 : 2})`}
              strokeWidth={1.2 + i * 0.15}
              filter="url(#glow1)"
              opacity={vis ? 1 : 0}
              style={{ transition: `opacity 1s ease ${0.3 + i * 0.12}s` }}
            />
          );
        })}
        {/* Bright convergence point */}
        <circle cx="760" cy="180" r={vis ? 40 : 0} fill={GOLD_MID} opacity="0.08" filter="url(#glow2)" style={{ transition: "r 1.5s ease 0.8s" }} />
        <circle cx="760" cy="180" r={vis ? 16 : 0} fill={GOLD_MID} opacity="0.2" filter="url(#glow1)" style={{ transition: "r 1.2s ease 1s" }} />
        <circle cx="760" cy="180" r={vis ? 4 : 0} fill={GOLD_MID} opacity="0.9" style={{ transition: "r 1s ease 1.1s" }} />
      </svg>
      {/* Grain overlay */}
      <div
        className="absolute inset-0 opacity-50"
        style={{
          background: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.04'/%3E%3C/svg%3E")`,
        }}
      />
    </div>
  );
}
```

- [ ] **Step 2: Create DecentralizingVisual.tsx**

Port `DecentralizingVisual` from inspiration. Key changes: TypeScript, `useInView` import, `useMemo` for stable node positions.

```typescript
// components/about/illustrations/DecentralizingVisual.tsx
import { useMemo } from "react";
import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const DEEP_PURPLE = "#1E1252";
const BLACK = "#000000";

interface Node {
  x: number;
  y: number;
  r: number;
  delay: number;
}

export function DecentralizingVisual() {
  const [ref, vis] = useInView();
  const nodes = useMemo(() => {
    const central = { x: 350, y: 60, r: 8 };
    const distributed: Node[] = [];
    for (let row = 0; row < 4; row++) {
      const count = 4 + row * 2;
      for (let col = 0; col < count; col++) {
        const x = 100 + (col / (count - 1)) * 500;
        const y = 140 + row * 65 + (Math.random() - 0.5) * 20;
        distributed.push({ x, y, r: 3 + Math.random() * 3, delay: 0.4 + row * 0.2 + col * 0.05 });
      }
    }
    return { central, distributed };
  }, []);

  return (
    <div
      ref={ref}
      className="rounded-2xl overflow-hidden relative"
      style={{
        aspectRatio: "16/10",
        background: `linear-gradient(180deg, ${DEEP_PURPLE}88, ${BLACK})`,
      }}
    >
      <svg viewBox="0 0 700 400" width="100%" height="100%" className="block">
        <defs>
          <filter id="nglow"><feGaussianBlur stdDeviation="3" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {/* Connection lines from central to distributed */}
        {nodes.distributed.map((n, i) => (
          <line
            key={`ln${i}`}
            x1={nodes.central.x} y1={nodes.central.y}
            x2={n.x} y2={n.y}
            stroke={VIOLET}
            strokeWidth="0.5"
            opacity={vis ? 0.15 : 0}
            style={{ transition: `opacity 0.8s ease ${n.delay}s` }}
          />
        ))}
        {/* Inter-node connections */}
        {nodes.distributed.map((n, i) => {
          const next = nodes.distributed[i + 1];
          if (!next || Math.abs(n.y - next.y) > 40) return null;
          return <line key={`c${i}`} x1={n.x} y1={n.y} x2={next.x} y2={next.y} stroke={VIOLET} strokeWidth="0.4" opacity={vis ? 0.2 : 0} style={{ transition: `opacity 1s ease ${n.delay + 0.3}s` }} />;
        })}
        {/* Central node */}
        <circle cx={nodes.central.x} cy={nodes.central.y} r={vis ? 20 : 0} fill={GOLD_MID} opacity="0.1" filter="url(#nglow)" style={{ transition: "r 0.8s ease 0.2s" }} />
        <circle cx={nodes.central.x} cy={nodes.central.y} r={vis ? nodes.central.r : 0} fill={GOLD_MID} filter="url(#nglow)" style={{ transition: "r 0.6s ease 0.3s" }} />
        {/* Distributed hexagonal nodes */}
        {nodes.distributed.map((n, i) => {
          const hexR = n.r;
          const hex = Array.from({ length: 6 }).map((_, j) => {
            const a = (Math.PI / 3) * j - Math.PI / 6;
            return `${n.x + hexR * Math.cos(a)},${n.y + hexR * Math.sin(a)}`;
          }).join(" ");
          return (
            <polygon
              key={`h${i}`}
              points={hex}
              fill={VIOLET}
              opacity={vis ? 0.5 + Math.random() * 0.3 : 0}
              filter="url(#nglow)"
              style={{ transition: `opacity 0.6s ease ${n.delay}s` }}
            />
          );
        })}
        {/* Labels */}
        <text x="350" y="35" textAnchor="middle" fill={GOLD_MID} opacity={vis ? 0.5 : 0} style={{ fontSize: 9, fontFamily: "'Space Mono', monospace", letterSpacing: 1.5, transition: "opacity 1s ease 0.5s" }}>CENTRALIZED</text>
        <text x="350" y="390" textAnchor="middle" fill={VIOLET} opacity={vis ? 0.4 : 0} style={{ fontSize: 9, fontFamily: "'Space Mono', monospace", letterSpacing: 1.5, transition: "opacity 1s ease 1.2s" }}>DISTRIBUTED</text>
      </svg>
    </div>
  );
}
```

- [ ] **Step 3: Create TimelineMural.tsx**

Port `TimelineMural` from inspiration. Identical structure, TypeScript types added.

```typescript
// components/about/illustrations/TimelineMural.tsx
import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const DEEP_PURPLE = "#1E1252";
const SITE_PURPLE_DARK = "#201358";

export function TimelineMural() {
  const [ref, vis] = useInView();
  const eras = [
    { label: "ATHENS", icon: (o: number) => <><rect x="10" y="50" width="6" height="40" rx="2" fill={VIOLET} opacity={o} /><rect x="26" y="45" width="6" height="45" rx="2" fill={VIOLET} opacity={o*0.8} /><rect x="42" y="50" width="6" height="40" rx="2" fill={VIOLET} opacity={o} /><path d="M6 48 L52 48" stroke={VIOLET} strokeWidth="2" opacity={o} /><path d="M6 44 L52 44 L30 28 Z" fill={VIOLET} opacity={o*0.4} /></> },
    { label: "PRESS", icon: (o: number) => <><rect x="14" y="40" width="30" height="38" rx="3" fill="none" stroke={VIOLET} strokeWidth="1.5" opacity={o} />{[0,1,2,3,4].map(j => <rect key={j} x={18+j*6} y={46+j*5} width={4} height={1} fill={VIOLET} opacity={o*0.6} />)}<circle cx="29" cy="78" r="5" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o*0.4} /></> },
    { label: "COFFEE", icon: (o: number) => <><path d="M16 55 Q16 80 20 82 L38 82 Q42 80 42 55 Z" fill="none" stroke={VIOLET} strokeWidth="1.5" opacity={o} /><path d="M42 60 Q52 60 52 68 Q52 76 42 76" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o*0.6} />{[0,1,2].map(j => <path key={j} d={`M${24+j*5} 50 Q${26+j*5} 42 ${24+j*5} 34`} fill="none" stroke={GOLD_MID} strokeWidth="1" opacity={o*0.3} />)}</> },
    { label: "PODCASTS", icon: (o: number) => <>{[12,8,4].map((r,j) => <circle key={j} cx="29" cy="65" r={r} fill="none" stroke={VIOLET} strokeWidth="1.2" opacity={o*(0.3+j*0.2)} />)}<rect x="26" y="62" width="6" height="12" rx="3" fill={VIOLET} opacity={o} /></> },
    { label: "NOW", icon: (o: number) => <>{Array.from({length:7}).map((_,j) => { const a=j*(Math.PI*2/7)-Math.PI/2; const x=29+14*Math.cos(a); const y=62+14*Math.sin(a); const hex=Array.from({length:6}).map((_,k)=>{const aa=k*Math.PI/3-Math.PI/6; return `${x+4*Math.cos(aa)},${y+4*Math.sin(aa)}`;}).join(" "); return <polygon key={j} points={hex} fill={j===0?GOLD_MID:VIOLET} opacity={o*(0.5+j*0.07)} />; })}<circle cx="29" cy="62" r="3" fill={GOLD_MID} opacity={o} /></> },
  ];

  return (
    <div
      ref={ref}
      className="max-w-[720px] rounded-[14px] overflow-hidden relative"
      style={{
        background: `linear-gradient(90deg, ${DEEP_PURPLE}88, ${SITE_PURPLE_DARK}66, ${DEEP_PURPLE}44)`,
        border: `1px solid ${VIOLET}15`,
      }}
    >
      <div className="flex">
        {eras.map((era, i) => (
          <div
            key={era.label}
            className="flex-1 text-center relative"
            style={{
              padding: "20px 8px 16px",
              opacity: vis ? 1 : 0,
              transition: `opacity 0.6s ease ${0.3 + i * 0.15}s`,
            }}
          >
            {i < eras.length - 1 && (
              <div className="absolute right-0 top-[20%] h-[60%] w-px" style={{ background: `${VIOLET}18` }} />
            )}
            <svg viewBox="0 0 58 100" width="58" height="80" className="block mx-auto mb-1.5">
              {era.icon(vis ? 1 : 0)}
            </svg>
            <span
              className="block font-mono text-[8px] tracking-[1.5px]"
              style={{ color: i === eras.length - 1 ? GOLD_MID : VIOLET + "88" }}
            >
              {era.label}
            </span>
            {i < eras.length - 1 && (
              <svg viewBox="0 0 20 10" width="16" height="8" className="absolute -right-2 top-1/2 -translate-y-1/2">
                <path d="M0 5 L14 5 M10 1 L14 5 L10 9" stroke={VIOLET} strokeWidth="1" opacity="0.3" fill="none" />
              </svg>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Create StewardingVisual.tsx**

Port `StewardingVisual` from inspiration. TypeScript, `useInView` from primitives.

```typescript
// components/about/illustrations/StewardingVisual.tsx
import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const DEEP_PURPLE = "#1E1252";
const BLACK = "#000000";

export function StewardingVisual() {
  const [ref, vis] = useInView();
  return (
    <div
      ref={ref}
      className="rounded-2xl overflow-hidden relative"
      style={{
        aspectRatio: "4/5",
        background: `linear-gradient(180deg, ${DEEP_PURPLE}, ${BLACK})`,
      }}
    >
      <svg viewBox="0 0 320 400" width="100%" height="100%" className="block">
        <defs>
          <filter id="sg1"><feGaussianBlur stdDeviation="6" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <linearGradient id="flowGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={VIOLET} />
            <stop offset="50%" stopColor={GOLD_MID} />
            <stop offset="100%" stopColor={VIOLET} />
          </linearGradient>
          <radialGradient id="lightPool" cx="0.5" cy="0.6" r="0.4">
            <stop offset="0%" stopColor={VIOLET} stopOpacity="0.15" />
            <stop offset="100%" stopColor={VIOLET} stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Pool of light */}
        <ellipse cx="160" cy="260" rx={vis ? 130 : 40} ry={vis ? 80 : 20} fill="url(#lightPool)" style={{ transition: "all 1.2s ease 0.3s" }} />
        {/* Noise at edges */}
        {Array.from({ length: 40 }).map((_, i) => {
          const side = i < 20 ? "left" : "right";
          const x = side === "left" ? 10 + Math.random() * 60 : 250 + Math.random() * 60;
          const y = 50 + Math.random() * 300;
          return <rect key={`n${i}`} x={x} y={y} width={2 + Math.random() * 8} height={1} fill={VIOLET} opacity={vis ? 0.08 + Math.random() * 0.08 : 0} style={{ transition: `opacity 1s ease ${0.5 + Math.random()}s` }} transform={`rotate(${Math.random() * 360} ${x} ${y})`} />;
        })}
        {/* Left figure */}
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.8s ease 0.5s" }}>
          <circle cx="105" cy="200" r="14" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="1" opacity="0.7" />
          <path d="M90 220 Q90 270 100 290 L110 290 Q120 270 120 220 Z" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="0.8" opacity="0.5" />
        </g>
        {/* Right figure */}
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.8s ease 0.7s" }}>
          <circle cx="215" cy="200" r="14" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="1" opacity="0.7" />
          <path d="M200 220 Q200 270 210 290 L220 290 Q230 270 230 220 Z" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="0.8" opacity="0.5" />
        </g>
        {/* Flowing meaning */}
        {[0, 1, 2, 3, 4].map(i => {
          const y = 210 + i * 12;
          return (
            <path
              key={`fl${i}`}
              d={`M120 ${y} Q160 ${y - 15 + i * 6} 200 ${y}`}
              fill="none"
              stroke="url(#flowGrad)"
              strokeWidth={1.5 - i * 0.2}
              opacity={vis ? 0.3 + i * 0.05 : 0}
              filter="url(#sg1)"
              style={{ transition: `opacity 0.8s ease ${0.8 + i * 0.15}s` }}
            />
          );
        })}
        {/* Central glow */}
        <circle cx="160" cy="225" r={vis ? 8 : 0} fill={GOLD_MID} opacity="0.2" filter="url(#sg1)" style={{ transition: "r 1s ease 1s" }} />
        <circle cx="160" cy="225" r={vis ? 3 : 0} fill={GOLD_MID} opacity="0.6" style={{ transition: "r 0.8s ease 1.1s" }} />
        {/* Label */}
        <text x="160" y="360" textAnchor="middle" fill={VIOLET} opacity={vis ? 0.3 : 0} style={{ fontSize: 8, fontFamily: "'Space Mono', monospace", letterSpacing: 2, transition: "opacity 1s ease 1.2s" }}>MEANING FLOWING THROUGH</text>
      </svg>
    </div>
  );
}
```

- [ ] **Step 5: Verify all files exist**

Run: `ls components/about/illustrations/`
Expected: `DecentralizingVisual.tsx HeroVisual.tsx StewardingVisual.tsx TimelineMural.tsx`

- [ ] **Step 6: Commit**

```bash
git add components/about/illustrations/HeroVisual.tsx components/about/illustrations/DecentralizingVisual.tsx components/about/illustrations/TimelineMural.tsx components/about/illustrations/StewardingVisual.tsx
git commit -m "feat(about): add SVG illustrations (hero, decentralizing, timeline, stewarding)"
```

---

### Task 3: SVG Illustrations (Part 2 — Values, Systems, ZeitgeistDJ, Closing)

**Files:**
- Create: `components/about/illustrations/ValuesVisual.tsx`
- Create: `components/about/illustrations/SystemsVisual.tsx`
- Create: `components/about/illustrations/ZeitgeistDJVisual.tsx`
- Create: `components/about/illustrations/ClosingVisual.tsx`

- [ ] **Step 1: Create ValuesVisual.tsx**

```typescript
// components/about/illustrations/ValuesVisual.tsx
import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const BRIGHT_PURPLE = "#6450C3";
const GOLD_MID = "#FFCC5F";

export function ValuesVisual() {
  const [ref, vis] = useInView();
  const vals = [
    { label: "POTLUCKING", render: (o: number) => (
      <svg viewBox="0 0 120 80" width="120" height="80">
        <ellipse cx="60" cy="40" rx="50" ry="30" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o * 0.4} />
        {[[35,28,8],[50,25,6],[68,30,7],[42,42,5],[60,45,9],[75,38,6],[55,34,4]].map(([cx,cy,r],i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill={i%3===0?GOLD_MID:i%3===1?VIOLET:BRIGHT_PURPLE} opacity={o * (0.2 + i * 0.06)} />
        ))}
      </svg>
    )},
    { label: "HUMILITY", render: (o: number) => (
      <svg viewBox="0 0 120 80" width="120" height="80">
        <circle cx="60" cy="40" r="28" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o * 0.4} />
        {[0,90,180,270].map((a,i) => {
          const rad = a * Math.PI / 180;
          return <line key={i} x1={60+24*Math.cos(rad)} y1={40+24*Math.sin(rad)} x2={60+28*Math.cos(rad)} y2={40+28*Math.sin(rad)} stroke={VIOLET} strokeWidth="1" opacity={o*0.5} />;
        })}
        <line x1="60" y1="40" x2="54" y2="16" stroke={GOLD_MID} strokeWidth="1.5" opacity={o * 0.8} />
        <line x1="60" y1="40" x2="64" y2="60" stroke={VIOLET} strokeWidth="1" opacity={o * 0.4} />
        <circle cx="60" cy="40" r="3" fill={GOLD_MID} opacity={o * 0.6} />
        <text x="60" y="11" textAnchor="middle" fill={VIOLET} opacity={o*0.25} style={{fontSize:5}}>?</text>
      </svg>
    )},
    { label: "FREE SPEECH", render: (o: number) => (
      <svg viewBox="0 0 120 80" width="120" height="80">
        <path d="M30 50 Q30 35 42 35 L52 35 Q58 35 58 42 L58 50 Q58 56 52 56 L44 56 L38 62 L40 56 L42 56 Q30 56 30 50 Z" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o * 0.5} />
        <path d="M62 45 L72 45" stroke={GOLD_MID} strokeWidth="0.8" opacity={o * 0.4} />
        <path d="M69 42 L72 45 L69 48" fill="none" stroke={GOLD_MID} strokeWidth="0.8" opacity={o * 0.4} />
        <path d="M80 35 Q92 35 92 48 Q92 58 84 60 Q80 60 80 55 Q83 55 85 50 Q87 45 84 40 Q80 38 80 35 Z" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o * 0.5} />
      </svg>
    )},
  ];

  return (
    <div ref={ref} className="flex gap-5 justify-center flex-wrap">
      {vals.map((v, i) => (
        <div
          key={v.label}
          className="text-center"
          style={{
            opacity: vis ? 1 : 0,
            transition: `opacity 0.6s ease ${0.3 + i * 0.15}s`,
          }}
        >
          {v.render(vis ? 1 : 0)}
          <span className="block font-mono text-[8px] tracking-[1.5px] mt-1" style={{ color: VIOLET + "66" }}>
            {v.label}
          </span>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Create SystemsVisual.tsx**

```typescript
// components/about/illustrations/SystemsVisual.tsx
import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const DEEP_PURPLE = "#1E1252";
const BLACK = "#000000";

export function SystemsVisual() {
  const [ref, vis] = useInView();
  const layers = [
    { y: 280, label: "SCATTERED SIGNALS", color: VIOLET + "22" },
    { y: 210, label: "STRUCTURED DEMAND", color: VIOLET + "33" },
    { y: 140, label: "INTELLIGENCE", color: VIOLET + "44" },
    { y: 70, label: "ACTION", color: GOLD_MID + "22" },
  ];

  return (
    <div
      ref={ref}
      className="rounded-2xl overflow-hidden relative"
      style={{
        aspectRatio: "16/10",
        background: `linear-gradient(180deg, ${DEEP_PURPLE}66, ${BLACK})`,
      }}
    >
      <svg viewBox="0 0 700 400" width="100%" height="100%" className="block">
        <defs>
          <filter id="syglow"><feGaussianBlur stdDeviation="4" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {/* Layer planes */}
        {layers.map((l, i) => (
          <g key={i} opacity={vis ? 1 : 0} style={{ transition: `opacity 0.7s ease ${0.3 + i * 0.2}s` }}>
            <path d={`M100 ${l.y} L350 ${l.y - 30} L600 ${l.y} L350 ${l.y + 30} Z`} fill={l.color} stroke={VIOLET} strokeWidth="0.5" opacity="0.6" />
            <text x="350" y={l.y + 4} textAnchor="middle" fill={i === 3 ? GOLD_MID : VIOLET} opacity="0.4" style={{ fontSize: 8, fontFamily: "'Space Mono', monospace", letterSpacing: 1.5 }}>{l.label}</text>
          </g>
        ))}
        {/* Scattered dots */}
        {Array.from({ length: 18 }).map((_, i) => {
          const x = 160 + Math.random() * 380;
          const y = 265 + Math.random() * 40;
          return <circle key={`sd${i}`} cx={x} cy={y} r={1.5} fill={VIOLET} opacity={vis ? 0.3 : 0} style={{ transition: `opacity 0.5s ease ${0.6 + i * 0.04}s` }} />;
        })}
        {/* Organized lines */}
        {Array.from({ length: 6 }).map((_, i) => {
          const x = 200 + i * 60;
          return <line key={`ol${i}`} x1={x} y1={225} x2={x} y2={195} stroke={VIOLET} strokeWidth="0.8" opacity={vis ? 0.25 : 0} style={{ transition: `opacity 0.6s ease ${0.8 + i * 0.08}s` }} />;
        })}
        {/* Connecting arcs */}
        {[0,1,2].map(i => (
          <path key={`arc${i}`} d={`M${220+i*80} 150 Q350 ${125-i*8} ${480-i*80} 150`} fill="none" stroke={VIOLET} strokeWidth="0.6" opacity={vis ? 0.2 : 0} filter="url(#syglow)" style={{ transition: `opacity 0.7s ease ${1 + i * 0.15}s` }} />
        ))}
        {/* Action nodes */}
        {[[280,62],[350,55],[420,62]].map(([cx,cy],i) => (
          <g key={`an${i}`} opacity={vis ? 1 : 0} style={{ transition: `opacity 0.6s ease ${1.2 + i * 0.15}s` }}>
            <circle cx={cx} cy={cy} r="10" fill={GOLD_MID} opacity="0.08" filter="url(#syglow)" />
            <circle cx={cx} cy={cy} r="4" fill={GOLD_MID} opacity="0.4" />
          </g>
        ))}
        {/* Vertical flow arrows */}
        {[0,1,2].map(i => {
          const x = 280 + i * 70;
          return (
            <g key={`va${i}`} opacity={vis ? 0.2 : 0} style={{ transition: `opacity 0.8s ease ${0.5 + i * 0.1}s` }}>
              <line x1={x} y1={290} x2={x} y2={85} stroke={VIOLET} strokeWidth="0.5" strokeDasharray="3 4" />
              <path d={`M${x-3} 90 L${x} 82 L${x+3} 90`} fill="none" stroke={VIOLET} strokeWidth="0.5" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
```

- [ ] **Step 3: Create ZeitgeistDJVisual.tsx**

```typescript
// components/about/illustrations/ZeitgeistDJVisual.tsx
import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const GOLD_START = "#947845";
const DEEP_PURPLE = "#1E1252";
const ROYAL_PURPLE = "#311C83";
const BLACK = "#000000";

export function ZeitgeistDJVisual() {
  const [ref, vis] = useInView();
  return (
    <div
      ref={ref}
      className="rounded-2xl overflow-hidden relative"
      style={{
        aspectRatio: "4/5",
        background: `radial-gradient(ellipse at 50% 60%, ${ROYAL_PURPLE}44, ${BLACK})`,
      }}
    >
      <svg viewBox="0 0 320 400" width="100%" height="100%" className="block">
        <defs>
          <filter id="djglow"><feGaussianBlur stdDeviation="5" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <linearGradient id="robeGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={ROYAL_PURPLE} />
            <stop offset="100%" stopColor={DEEP_PURPLE} />
          </linearGradient>
          <radialGradient id="vinylPurple" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stopColor={VIOLET} stopOpacity="0.8" />
            <stop offset="100%" stopColor={DEEP_PURPLE} stopOpacity="0.4" />
          </radialGradient>
          <radialGradient id="vinylGold" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stopColor={GOLD_MID} stopOpacity="0.7" />
            <stop offset="100%" stopColor={GOLD_START} stopOpacity="0.3" />
          </radialGradient>
        </defs>
        {/* Ambient glow */}
        <circle cx="160" cy="180" r={vis ? 100 : 30} fill={VIOLET} opacity="0.06" filter="url(#djglow)" style={{ transition: "r 1.5s ease 0.2s" }} />
        {/* Turntable */}
        <rect x="60" y="260" width="200" height="12" rx="4" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="0.8" opacity={vis ? 0.6 : 0} style={{ transition: "opacity 0.8s ease 0.3s" }} />
        {/* Left vinyl */}
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.8s ease 0.5s" }}>
          <circle cx="110" cy="255" r="32" fill="url(#vinylPurple)" />
          {[24, 20, 16, 12].map((r, i) => <circle key={i} cx="110" cy="255" r={r} fill="none" stroke={VIOLET} strokeWidth="0.3" opacity="0.3" />)}
          <circle cx="110" cy="255" r="4" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="0.5" />
        </g>
        {/* Right vinyl */}
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.8s ease 0.6s" }}>
          <circle cx="210" cy="255" r="32" fill="url(#vinylGold)" />
          {[24, 20, 16, 12].map((r, i) => <circle key={i} cx="210" cy="255" r={r} fill="none" stroke={GOLD_MID} strokeWidth="0.3" opacity="0.3" />)}
          <circle cx="210" cy="255" r="4" fill={DEEP_PURPLE} stroke={GOLD_MID} strokeWidth="0.5" />
        </g>
        {/* DJ Figure */}
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.8s ease 0.4s" }}>
          <path d="M130 180 Q120 220 110 260 L210 260 Q200 220 190 180 Q175 170 160 168 Q145 170 130 180 Z" fill="url(#robeGrad)" opacity="0.7" />
          <path d="M140 178 Q140 148 160 140 Q180 148 180 178 Q170 172 160 170 Q150 172 140 178 Z" fill={ROYAL_PURPLE} opacity="0.8" />
          <ellipse cx="160" cy="164" rx="10" ry="12" fill={DEEP_PURPLE} opacity="0.6" />
          <circle cx="155" cy="162" r="1.5" fill={VIOLET} opacity="0.7" filter="url(#djglow)" />
          <circle cx="165" cy="162" r="1.5" fill={VIOLET} opacity="0.7" filter="url(#djglow)" />
        </g>
        {/* Headphones */}
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.6s ease 0.7s" }}>
          <path d="M138 155 Q138 130 160 128 Q182 130 182 155" fill="none" stroke={GOLD_MID} strokeWidth="2.5" opacity="0.7" />
          <rect x="133" y="152" width="10" height="14" rx="4" fill={GOLD_MID} opacity="0.5" />
          <rect x="177" y="152" width="10" height="14" rx="4" fill={GOLD_MID} opacity="0.5" />
        </g>
        {/* Clock pendant */}
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.6s ease 0.8s" }}>
          <line x1="160" y1="178" x2="160" y2="198" stroke={GOLD_MID} strokeWidth="0.5" opacity="0.5" />
          <circle cx="160" cy="202" r="6" fill="none" stroke={GOLD_MID} strokeWidth="1" opacity="0.6" />
          <line x1="160" y1="202" x2="160" y2="198" stroke={GOLD_MID} strokeWidth="0.6" opacity="0.5" />
          <line x1="160" y1="202" x2="163" y2="203" stroke={GOLD_MID} strokeWidth="0.6" opacity="0.5" />
        </g>
        {/* Wand + energy */}
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.7s ease 0.6s" }}>
          <line x1="190" y1="210" x2="230" y2="180" stroke={GOLD_MID} strokeWidth="1.5" opacity="0.5" />
          {Array.from({ length: 8 }).map((_, i) => {
            const angle = (i / 8) * Math.PI * 0.8 - Math.PI * 0.4;
            const dist = 15 + i * 4;
            const px = 230 + Math.cos(angle) * dist;
            const py = 180 + Math.sin(angle) * dist - i * 3;
            return <circle key={i} cx={px} cy={py} r={2 - i * 0.15} fill={VIOLET} opacity={vis ? 0.4 - i * 0.03 : 0} filter="url(#djglow)" style={{ transition: `opacity 0.5s ease ${1 + i * 0.1}s` }} />;
          })}
        </g>
        {/* Floating bubbles */}
        {[[130, 120, 8], [180, 100, 6], [150, 80, 5], [195, 70, 4], [165, 50, 3]].map(([x, y, r], i) => (
          <g key={`cb${i}`} opacity={vis ? 0.2 + i * 0.03 : 0} style={{ transition: `opacity 0.6s ease ${1.2 + i * 0.15}s` }}>
            <circle cx={x} cy={y} r={r} fill="none" stroke={VIOLET} strokeWidth="0.6" />
            {r > 5 && <circle cx={x} cy={y} r={1} fill={VIOLET} opacity="0.3" />}
          </g>
        ))}
        {/* Labels */}
        <text x="110" y="300" textAnchor="middle" fill={VIOLET} opacity={vis ? 0.3 : 0} style={{ fontSize: 7, fontFamily: "'Space Mono', monospace", letterSpacing: 1, transition: "opacity 1s ease 1s" }}>SIDE A</text>
        <text x="210" y="300" textAnchor="middle" fill={GOLD_MID} opacity={vis ? 0.3 : 0} style={{ fontSize: 7, fontFamily: "'Space Mono', monospace", letterSpacing: 1, transition: "opacity 1s ease 1s" }}>SIDE B</text>
      </svg>
    </div>
  );
}
```

- [ ] **Step 4: Create ClosingVisual.tsx**

```typescript
// components/about/illustrations/ClosingVisual.tsx
import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const GOLD_START = "#947845";
const DEEP_PURPLE = "#1E1252";
const BLACK = "#000000";

export function ClosingVisual() {
  const [ref, vis] = useInView();
  return (
    <div
      ref={ref}
      className="max-w-[640px] mx-auto rounded-2xl overflow-hidden relative"
      style={{
        aspectRatio: "21/9",
        background: `linear-gradient(180deg, ${BLACK}, ${DEEP_PURPLE}88)`,
      }}
    >
      <svg viewBox="0 0 840 360" width="100%" height="100%" className="block">
        <defs>
          <radialGradient id="dawn" cx="0.5" cy="0.35" r="0.35">
            <stop offset="0%" stopColor={GOLD_MID} stopOpacity="0.5" />
            <stop offset="50%" stopColor={GOLD_START} stopOpacity="0.15" />
            <stop offset="100%" stopColor={GOLD_START} stopOpacity="0" />
          </radialGradient>
          <filter id="cg"><feGaussianBlur stdDeviation="3" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {/* Dawn light */}
        <ellipse cx="420" cy="130" rx={vis ? 200 : 40} ry={vis ? 100 : 20} fill="url(#dawn)" style={{ transition: "all 1.5s ease 0.3s" }} />
        {/* Converging lines */}
        {Array.from({ length: 20 }).map((_, i) => {
          const startX = i * 44;
          const startY = 340 + (Math.random() - 0.5) * 30;
          return (
            <line
              key={`cl${i}`}
              x1={startX} y1={startY}
              x2={420} y2={130 + Math.random() * 20}
              stroke={VIOLET}
              strokeWidth={0.6 + Math.random() * 0.4}
              opacity={vis ? 0.12 + Math.random() * 0.12 : 0}
              filter="url(#cg)"
              style={{ transition: `opacity 1s ease ${0.5 + i * 0.06}s` }}
            />
          );
        })}
        {/* Core light */}
        <circle cx="420" cy="130" r={vis ? 12 : 0} fill={GOLD_MID} opacity="0.15" filter="url(#cg)" style={{ transition: "r 1.2s ease 0.8s" }} />
        <circle cx="420" cy="130" r={vis ? 4 : 0} fill={GOLD_MID} opacity="0.6" style={{ transition: "r 1s ease 1s" }} />
        {/* Landscape */}
        <path d="M0 300 Q100 280 200 290 Q300 270 420 260 Q540 270 640 290 Q740 280 840 300 L840 360 L0 360 Z" fill={DEEP_PURPLE} opacity={vis ? 0.4 : 0} style={{ transition: "opacity 1s ease 0.4s" }} />
      </svg>
    </div>
  );
}
```

- [ ] **Step 5: Verify all illustration files exist**

Run: `ls components/about/illustrations/`
Expected: `ClosingVisual.tsx DecentralizingVisual.tsx HeroVisual.tsx StewardingVisual.tsx SystemsVisual.tsx TimelineMural.tsx ValuesVisual.tsx ZeitgeistDJVisual.tsx`

- [ ] **Step 6: Commit**

```bash
git add components/about/illustrations/ValuesVisual.tsx components/about/illustrations/SystemsVisual.tsx components/about/illustrations/ZeitgeistDJVisual.tsx components/about/illustrations/ClosingVisual.tsx
git commit -m "feat(about): add SVG illustrations (values, systems, zeitgeist DJ, closing)"
```

---

### Task 4: Section Components (Part 1 — Hero, Decentralizing, WhyDialogue, Stewarding)

**Files:**
- Create: `components/about/sections/AboutHero.tsx`
- Create: `components/about/sections/DecentralizingSection.tsx`
- Create: `components/about/sections/WhyDialogueSection.tsx`
- Create: `components/about/sections/StewardingSection.tsx`

- [ ] **Step 1: Create AboutHero.tsx**

```typescript
// components/about/sections/AboutHero.tsx
import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { HeroVisual } from "../illustrations/HeroVisual";

export function AboutHero() {
  return (
    <section id="hero" className="pt-[120px] pb-20 px-6 text-center">
      <Fade>
        <h1 className="font-author text-[clamp(36px,6vw,66px)] font-bold text-dld-white leading-[1.08] mx-auto mb-6 max-w-[800px]">
          Infrastructure for <GoldText>dialogue activism</GoldText>
        </h1>
      </Fade>
      <Fade delay={0.1}>
        <p className="font-dm-sans text-[clamp(17px,2.2vw,20px)] leading-relaxed text-dld-white/[0.73] max-w-[640px] mx-auto mb-12">
          We&apos;re building the coordination layer that turns scattered audience demand into
          conversations that move culture forward. Fans shape which dialogues happen. Hosts act on
          real signal. Society gets the conversations it actually needs.
        </p>
      </Fade>
      <Fade delay={0.2}>
        <HeroVisual />
      </Fade>
    </section>
  );
}
```

- [ ] **Step 2: Create DecentralizingSection.tsx**

```typescript
// components/about/sections/DecentralizingSection.tsx
import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { DecentralizingVisual } from "../illustrations/DecentralizingVisual";

export function DecentralizingSection() {
  return (
    <section id="decentralizing" className="pt-[60px] pb-20">
      <div className="max-w-[960px] mx-auto px-6">
        <div className="max-w-[720px]">
          <Fade>
            <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
              The name
            </GoldText>
            <h2 className="font-author text-[clamp(32px,5vw,48px)] font-bold text-dld-white leading-[1.15] mb-6">
              <span className="text-dld-violet">d</span>ecentralizing the{" "}
              <span className="text-dld-violet">Logos</span>
            </h2>
          </Fade>
          <Fade delay={0.1}>
            <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
              <em>Logos</em> — the Greek root for reason, discourse, meaning itself. For millennia,
              the power to frame public conversation belonged to whoever controlled the podium:
              monarchs, editors, algorithms.
            </p>
          </Fade>
          <Fade delay={0.15}>
            <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
              d<em>Logos</em> distributes that power. When thousands of fans can nominate, vote, and
              rally around the conversations they need to hear, the logos stops being dictated from
              above. It emerges from the collective.
            </p>
          </Fade>
          <Fade delay={0.2}>
            <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-8">
              We let anyone champion a call for dialogue — while supporting the creators, speakers,
              and causes who also believe that more conversation, not less, is the path forward.
              Your voice alone is a comment. Your voices together are a signal no host can ignore.
            </p>
          </Fade>
          <Fade delay={0.25}>
            <DecentralizingVisual />
          </Fade>
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 3: Create WhyDialogueSection.tsx**

```typescript
// components/about/sections/WhyDialogueSection.tsx
import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { TimelineCard } from "../primitives/TimelineCard";
import { TimelineMural } from "../illustrations/TimelineMural";

const VIOLET = "#826BFF";

export function WhyDialogueSection() {
  return (
    <section id="why-dialogue" className="py-20">
      <div className="max-w-[960px] mx-auto px-6">
        <Fade>
          <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
            Why dialogue
          </GoldText>
          <h2 className="font-author text-[clamp(32px,5vw,48px)] font-bold text-dld-white leading-[1.15] max-w-[600px] mb-3">
            Free civilizations were built on it
          </h2>
          <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] max-w-[560px] mb-10">
            Every era that expanded human freedom did so through better conversation — richer
            debate, wider access, more honest confrontation with complexity. The medium changes.
            The principle doesn&apos;t.
          </p>
          <p className="font-mono text-[11px] text-dld-violet/[0.53] mb-6 tracking-[0.5px]">
            Tap any era to expand &darr;
          </p>
        </Fade>
        <div className="max-w-[600px]">
          <TimelineCard
            era="Ancient Athens"
            insight="The agora turned dialogue into civic architecture. Citizens didn't just speak — they shaped law and philosophy face-to-face. Democracy was, literally, government by discussion."
            delay={0.1}
          />
          <TimelineCard
            era="The printing press"
            insight="Gutenberg decentralized knowledge. Within decades, the Reformation, the Scientific Revolution, and the Enlightenment followed. When more people could publish, more ideas could compete."
            delay={0.15}
          />
          <TimelineCard
            era="Coffee houses & salons"
            insight="17th-century London coffee houses were called 'penny universities.' For the price of a cup, anyone could join conversations that reshaped finance, science, and politics."
            delay={0.2}
          />
          <TimelineCard
            era="The long-form podcast era"
            insight="Three-hour conversations between thoughtful people became the dominant medium for ideas. Audiences proved they hunger for depth — they just lacked infrastructure to shape what gets discussed."
            delay={0.25}
          />
          <TimelineCard
            era="Now — Dialogue activism"
            insight="For the first time, fans and listeners can directly shape which conversations happen — not by shouting into algorithms, but by organizing real demand. Nominate the guests who need to be heard. Vote to build visible proof. Rally others to push a conversation past the tipping point. dLogos gives you the infrastructure to turn your conviction into a signal that hosts, speakers, and the culture at large can't ignore. The question isn't whether you have opinions about what conversations matter. You do. The question is whether those opinions ever reach the people who book the guests and set the agenda. Now they can."
            delay={0.3}
            isLast
            accentColor={VIOLET}
          />
        </div>
        <Fade delay={0.35}>
          <div className="mt-10">
            <TimelineMural />
          </div>
        </Fade>
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Create StewardingSection.tsx**

```typescript
// components/about/sections/StewardingSection.tsx
import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { StewardingVisual } from "../illustrations/StewardingVisual";

export function StewardingSection() {
  return (
    <section id="stewarding" className="py-20">
      <div className="max-w-[960px] mx-auto px-6">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-12 items-center">
          <div>
            <Fade>
              <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
                Our craft
              </GoldText>
              <h2 className="font-author text-[clamp(32px,5vw,48px)] font-bold text-dld-white leading-[1.15] max-w-[500px] mb-6">
                Stewarding the art of <em>dialogos</em>
              </h2>
            </Fade>
            <Fade delay={0.1}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
                The ancient Greeks had a word for conversation conducted in good faith, with the aim
                of mutual understanding: <em>dialogos</em>. It meant &ldquo;meaning flowing
                through&rdquo; — not debate as combat, but discourse as a shared pursuit of clarity.
              </p>
            </Fade>
            <Fade delay={0.15}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
                That art is under pressure. Algorithms reward provocation over nuance.
                AI-generated content floods every channel with volume, drowning signal in noise.
                Attention spans compress. The conversations with the highest stakes often never
                happen because no one builds the stage.
              </p>
            </Fade>
            <Fade delay={0.2}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
                dLogos exists to steward <em>dialogos</em> into the digital age. We aggregate the
                scattered energy of audiences — the tweets, the Reddit threads, the group chat
                takes — and forge it into clear demand that hosts can act on. We give fans the
                infrastructure to collectively say: <em>this conversation needs to happen, and
                here&apos;s proof.</em>
              </p>
            </Fade>
            <Fade delay={0.25}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73]">
                Because the answer to bad speech was always more speech. And the answer to a
                fragmented attention economy is better coordination around the conversations that
                matter.
              </p>
            </Fade>
          </div>
          <Fade delay={0.15}>
            <div className="max-w-[300px] md:max-w-[280px]">
              <StewardingVisual />
            </div>
          </Fade>
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 5: Verify files exist**

Run: `ls components/about/sections/`
Expected: `AboutHero.tsx DecentralizingSection.tsx StewardingSection.tsx WhyDialogueSection.tsx`

- [ ] **Step 6: Commit**

```bash
git add components/about/sections/AboutHero.tsx components/about/sections/DecentralizingSection.tsx components/about/sections/WhyDialogueSection.tsx components/about/sections/StewardingSection.tsx
git commit -m "feat(about): add section components (hero, decentralizing, why dialogue, stewarding)"
```

---

### Task 5: Section Components (Part 2 — Mission/Vision/Values, WhatWeBuild, ZeitgeistDJ, Closing, Team)

**Files:**
- Create: `components/about/sections/MissionVisionValues.tsx`
- Create: `components/about/sections/WhatWeBuildSection.tsx`
- Create: `components/about/sections/ZeitgeistDJSection.tsx`
- Create: `components/about/sections/ClosingSection.tsx`
- Create: `components/about/sections/TeamSection.tsx`

- [ ] **Step 1: Create MissionVisionValues.tsx**

```typescript
// components/about/sections/MissionVisionValues.tsx
import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { ValueCard } from "../primitives/ValueCard";
import { ValuesVisual } from "../illustrations/ValuesVisual";

const VIOLET = "#826BFF";
const BRIGHT_PURPLE = "#6450C3";

export function MissionVisionValues() {
  return (
    <section id="mission-vision" className="py-20">
      <div className="max-w-[960px] mx-auto px-6">
        {/* Mission + Vision */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-12">
          <Fade>
            <div className="h-full" style={{ borderLeft: `3px solid ${VIOLET}`, paddingLeft: 24 }}>
              <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-3 block">
                Mission
              </GoldText>
              <p className="font-author text-[22px] font-medium leading-[1.4] text-dld-white m-0">
                To catalyze valuable conversations.
              </p>
            </div>
          </Fade>
          <Fade delay={0.1}>
            <div className="h-full" style={{ borderLeft: `3px solid ${BRIGHT_PURPLE}`, paddingLeft: 24 }}>
              <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-3 block">
                Vision
              </GoldText>
              <p className="font-author text-[22px] font-medium leading-[1.4] text-dld-white m-0">
                The infrastructure layer that transforms zeitgeist energy into timely dialogues and
                funding for causes.
              </p>
            </div>
          </Fade>
        </div>

        {/* Values */}
        <Fade delay={0.15}>
          <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-5 block">
            Values
          </GoldText>
        </Fade>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <ValueCard
            icon="🍲"
            title="Potlucking"
            description="Every voice contributes to the feast of ideas. No one person holds the menu — the community shapes what gets served."
            delay={0.2}
          />
          <ValueCard
            icon="🧭"
            title="Intellectual humility"
            description="Curiosity over certainty. We champion those who admit 'I might be wrong' and build tools that reward genuine questions."
            delay={0.25}
          />
          <ValueCard
            icon="🗣️"
            title="Compassionate free speech"
            description="Open dialogue, grounded in respect. Freedom to speak authentically, paired with the responsibility to listen with genuine empathy."
            delay={0.3}
          />
        </div>
        <Fade delay={0.35}>
          <div className="mt-12">
            <ValuesVisual />
          </div>
        </Fade>
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Create WhatWeBuildSection.tsx**

```typescript
// components/about/sections/WhatWeBuildSection.tsx
import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { PillarBlock } from "../primitives/PillarBlock";
import { SystemsVisual } from "../illustrations/SystemsVisual";

export function WhatWeBuildSection() {
  return (
    <section id="what-we-build" className="py-20">
      <div className="max-w-[960px] mx-auto px-6">
        <Fade>
          <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
            What we build
          </GoldText>
          <h2 className="font-author text-[clamp(32px,5vw,48px)] font-bold text-dld-white leading-[1.15] max-w-[600px] mb-10">
            Dialogue infrastructure, end to end
          </h2>
        </Fade>
        <PillarBlock
          number="01"
          title="Demand aggregation"
          description="Fans nominate guests, vote on conversations, suggest questions and topics. Scattered interest across X, Reddit, and group chats becomes structured, visible demand — with proof attached."
          delay={0.1}
        />
        <PillarBlock
          number="02"
          title="Intelligence layer"
          description="AI-native analysis surfaces which conversations the zeitgeist actually needs right now: trending topics, emerging speaker pairings, and community-curated questions that go beyond 'who should be on the show.'"
          delay={0.15}
        />
        <PillarBlock
          number="03"
          title="Activation tools"
          description="Champions share campaigns, rally supporters, and pledge capital toward making conversations happen. Every action compounds: votes become social proof, social proof becomes momentum, momentum draws hosts in."
          delay={0.2}
        />
        <PillarBlock
          number="04"
          title="Creator and cause support"
          description="Pledges flow to speakers and beneficiaries tied to specific conversations. Sponsors back high-momentum cultural moments with clear value alignment. Hosts get verified demand data — not guesswork."
          delay={0.25}
        />
        <Fade delay={0.3}>
          <div className="mt-2">
            <SystemsVisual />
          </div>
        </Fade>
      </div>
    </section>
  );
}
```

- [ ] **Step 3: Create ZeitgeistDJSection.tsx**

```typescript
// components/about/sections/ZeitgeistDJSection.tsx
import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { ZeitgeistDJVisual } from "../illustrations/ZeitgeistDJVisual";

export function ZeitgeistDJSection() {
  return (
    <section id="zeitgeist-dj" className="py-20">
      <div className="max-w-[960px] mx-auto px-6">
        <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-12 items-center">
          <Fade delay={0.05}>
            <div className="max-w-[300px] md:max-w-[280px]">
              <ZeitgeistDJVisual />
            </div>
          </Fade>
          <div>
            <Fade>
              <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
                Our ethos
              </GoldText>
              <h2 className="font-author text-[clamp(32px,5vw,48px)] font-bold text-dld-white leading-[1.15] mb-6">
                Zeitgeist DJs
              </h2>
            </Fade>
            <Fade delay={0.1}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
                A DJ reads the room, senses what&apos;s rising, and puts the right track on at the
                right moment. We do the same with conversations.
              </p>
            </Fade>
            <Fade delay={0.15}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] mb-5">
                Our AI tools monitor where cultural attention is concentrating. Our community
                curates which conversations deserve that attention. And our platform gives anyone —
                fans, speakers, organizations — the infrastructure to make those conversations real
                before the window closes.
              </p>
            </Fade>
            <Fade delay={0.2}>
              <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73]">
                We don&apos;t tell people what to care about. We make visible what they already care
                about, then give them a way to act together. The DJ doesn&apos;t write the music.
                The DJ makes sure the right song reaches the right room at the right time.
              </p>
            </Fade>
          </div>
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Create ClosingSection.tsx**

```typescript
// components/about/sections/ClosingSection.tsx
import Link from "next/link";
import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { ClosingVisual } from "../illustrations/ClosingVisual";

const VIOLET = "#826BFF";
const BRIGHT_PURPLE = "#6450C3";

export function ClosingSection() {
  return (
    <section id="closing" className="pt-20 pb-[100px]">
      <div className="max-w-[700px] mx-auto px-6 text-center">
        <Fade>
          <h2 className="font-author text-[clamp(28px,4.5vw,40px)] font-bold text-dld-white leading-[1.15] mx-auto mb-6">
            Great civilizations were built on dialogue.
            <br />
            <GoldText>We&apos;re restoring that infrastructure</GoldText> for the age of AI.
          </h2>
        </Fade>
        <Fade delay={0.1}>
          <p className="font-dm-sans text-[17px] leading-[1.75] text-dld-white/[0.73] max-w-[560px] mx-auto mb-10">
            The conversations that need to happen won&apos;t schedule themselves. dLogos gives
            fans, hosts, and organizations the tools to coordinate around what matters — before
            the window closes.
          </p>
        </Fade>
        <Fade delay={0.15}>
          <ClosingVisual />
        </Fade>
        <Fade delay={0.2}>
          <div className="flex gap-4 justify-center flex-wrap mt-10">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl font-author text-[15px] font-bold text-white no-underline transition-all duration-200 hover:-translate-y-0.5"
              style={{
                background: `linear-gradient(135deg, ${VIOLET}, ${BRIGHT_PURPLE})`,
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.boxShadow = `0 8px 24px ${VIOLET}44`;
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.boxShadow = "none";
              }}
            >
              Shape a conversation &rarr;
            </Link>
            <a
              href="https://twitter.com/dlogosxyz"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl font-author text-[15px] font-medium text-white no-underline transition-colors duration-200"
              style={{ border: `1px solid ${VIOLET}66` }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.borderColor = VIOLET;
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.borderColor = VIOLET + "66";
              }}
            >
              Follow @dlogosxyz
            </a>
          </div>
        </Fade>
      </div>
    </section>
  );
}
```

- [ ] **Step 5: Create TeamSection.tsx**

```typescript
// components/about/sections/TeamSection.tsx
import { Fade } from "../primitives/Fade";
import { GoldText } from "../primitives/GoldText";
import { GlassCard } from "@/components/v3/V3Primitives";
import { GoldRingAvatar } from "@/components/v3/V3Primitives";

const founders = [
  {
    name: "Ankit",
    role: "Co-founder & CEO",
    bio: "Leads product, engineering, design, operations, and fundraising.",
  },
  {
    name: "Brian Lowenstein",
    role: "Co-founder & COO",
    bio: "Leads go-to-market, podcaster relationships, partnerships, and brand.",
  },
];

export function TeamSection() {
  return (
    <section className="py-20">
      <div className="max-w-[960px] mx-auto px-6">
        <Fade>
          <div className="text-center mb-10">
            <GoldText className="font-mono text-[11px] font-bold tracking-[2px] uppercase mb-4 block">
              The team
            </GoldText>
          </div>
        </Fade>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-[640px] mx-auto">
          {founders.map((founder, i) => (
            <Fade key={founder.name} delay={0.1 + i * 0.1}>
              <GlassCard className="p-6">
                <div className="flex items-center gap-4 mb-3">
                  <GoldRingAvatar name={founder.name} size="lg" />
                  <div>
                    <h4 className="font-author text-lg font-bold text-dld-white leading-tight">
                      {founder.name}
                    </h4>
                    <p className="font-mono text-[11px] text-dld-violet/70 tracking-wide">
                      {founder.role}
                    </p>
                  </div>
                </div>
                <p className="font-dm-sans text-sm leading-relaxed text-dld-white/60 m-0">
                  {founder.bio}
                </p>
              </GlassCard>
            </Fade>
          ))}
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 6: Verify files exist**

Run: `ls components/about/sections/`
Expected: `AboutHero.tsx ClosingSection.tsx DecentralizingSection.tsx MissionVisionValues.tsx StewardingSection.tsx TeamSection.tsx WhatWeBuildSection.tsx WhyDialogueSection.tsx ZeitgeistDJSection.tsx`

- [ ] **Step 7: Commit**

```bash
git add components/about/sections/
git commit -m "feat(about): add section components (mission, what-we-build, zeitgeist, closing, team)"
```

---

### Task 6: Page Component & SEO

**Files:**
- Create: `pages/about-us.tsx`
- Modify: `lib/seo.ts` (add `aboutUs` entry)

- [ ] **Step 1: Add SEO entry to lib/seo.ts**

Add the `aboutUs` key to the `PAGE_SEO` object:

```typescript
aboutUs: {
  title: "About dLogos — Infrastructure for Dialogue Activism",
  description:
    "dLogos is building the coordination layer that turns scattered audience demand into conversations that move culture forward.",
},
```

- [ ] **Step 2: Create pages/about-us.tsx**

```typescript
// pages/about-us.tsx
import { useState, useEffect, useCallback } from "react";
import { LandingLayout } from "@/components/ui/layouts/LandingLayout";
import { PAGE_SEO } from "@/lib/seo";
import { DotNav, SECTIONS } from "@/components/about/primitives/DotNav";
import { SectionDivider } from "@/components/about/primitives/SectionDivider";
import { AboutHero } from "@/components/about/sections/AboutHero";
import { DecentralizingSection } from "@/components/about/sections/DecentralizingSection";
import { WhyDialogueSection } from "@/components/about/sections/WhyDialogueSection";
import { StewardingSection } from "@/components/about/sections/StewardingSection";
import { MissionVisionValues } from "@/components/about/sections/MissionVisionValues";
import { WhatWeBuildSection } from "@/components/about/sections/WhatWeBuildSection";
import { ZeitgeistDJSection } from "@/components/about/sections/ZeitgeistDJSection";
import { ClosingSection } from "@/components/about/sections/ClosingSection";
import { TeamSection } from "@/components/about/sections/TeamSection";

const ROYAL_PURPLE = "#311C83";
const GOLD_MID = "#FFCC5F";

export default function AboutUsPage() {
  const [scrollY, setScrollY] = useState(0);
  const [activeSection, setActiveSection] = useState("hero");

  // Parallax scroll tracking
  useEffect(() => {
    const handleScroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // IntersectionObserver for active section tracking
  useEffect(() => {
    const observers: IntersectionObserver[] = [];
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (!el) return;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) setActiveSection(s.id);
        },
        { threshold: 0.3 }
      );
      observer.observe(el);
      observers.push(observer);
    });
    return () => observers.forEach((o) => o.disconnect());
  }, []);

  return (
    <LandingLayout seo={PAGE_SEO.aboutUs}>
      <div className="relative min-h-screen overflow-x-hidden">
        {/* Ambient background gradients */}
        <div className="fixed inset-0 pointer-events-none z-0">
          <div
            className="absolute left-1/2 w-[120vw] h-[60vh]"
            style={{
              top: "10%",
              transform: `translate(-50%, ${scrollY * -0.05}px)`,
              background: `radial-gradient(ellipse at center, ${ROYAL_PURPLE}18 0%, transparent 70%)`,
            }}
          />
          <div
            className="absolute w-[50vw] h-[50vh]"
            style={{
              top: "55%",
              right: "-10%",
              background: `radial-gradient(ellipse at center, ${GOLD_MID}08 0%, transparent 65%)`,
            }}
          />
        </div>

        {/* Dot nav */}
        <DotNav activeSection={activeSection} />

        {/* Sections */}
        <div className="relative z-[1]">
          <AboutHero />
          <SectionDivider />
          <DecentralizingSection />
          <SectionDivider />
          <WhyDialogueSection />
          <SectionDivider />
          <StewardingSection />
          <SectionDivider />
          <MissionVisionValues />
          <SectionDivider />
          <WhatWeBuildSection />
          <SectionDivider />
          <ZeitgeistDJSection />
          <SectionDivider />
          <ClosingSection />
          <TeamSection />

          {/* Footer tagline */}
          <footer className="px-6 pb-12 text-center">
            <p className="font-mono text-[11px] text-dld-white/[0.27] m-0 tracking-[0.5px]">
              dLogos &middot; dlogos.xyz &middot; Shape the dialogues that shape the future
            </p>
          </footer>
        </div>
      </div>
    </LandingLayout>
  );
}
```

- [ ] **Step 3: Verify page file exists**

Run: `ls pages/about-us.tsx`
Expected: `pages/about-us.tsx`

- [ ] **Step 4: Run TypeScript type check**

Run: `npx tsc --noEmit 2>&1 | head -30`
Expected: No errors related to `about-us` or `about/` components. Fix any issues.

- [ ] **Step 5: Run dev server and verify page loads**

Run: `npm run dev` (in background)
Then open `http://localhost:3000/about-us` in browser. Verify:
- Page renders with LandingLayout (Navbar + Footer visible)
- All 9 sections visible with correct content
- SVG illustrations render
- Fade animations trigger on scroll
- Dot nav visible on desktop (right side)
- Dot nav highlights correct section on scroll
- Timeline cards expand/collapse on click
- Value cards hover-lift
- CTA buttons link correctly

- [ ] **Step 6: Commit**

```bash
git add pages/about-us.tsx lib/seo.ts
git commit -m "feat(about): add /about-us page with all sections, illustrations, and dot nav"
```

---

### Task 7: Build Verification

- [ ] **Step 1: Run production build**

Run: `npm run build 2>&1 | tail -20`
Expected: Build succeeds with no errors. The `/about-us` page should appear in the build output.

- [ ] **Step 2: Fix any build errors**

If there are TypeScript or build errors, fix them and re-run the build.

- [ ] **Step 3: Final commit (if fixes were needed)**

```bash
git add -A
git commit -m "fix(about): resolve build issues"
```
