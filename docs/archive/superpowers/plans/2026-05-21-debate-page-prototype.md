# Debate Page Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a static prototype of the official debate page at `/prototypes/debate` — boxing-fight-card aesthetic, two speakers with red/blue rings reusing the gold-ring construction, motion as the largest page element, "back a side" boost flow that auto-fires a side-tagged share modal on confirm, and a 70/20/5/5 payout split visualised inline.

**Architecture:** Mirrors the existing `prototypes/nom-6/` layout. One Next.js Pages-Router page at `pages/prototypes/debate.tsx` composes ~11 section components living in `prototypes/debate/components/`. All data is static and lives in `components/data.ts`. The post-stake state is simulated via a `?staked=A|B` query parameter — no Stripe roundtrip, no backend. Verification is visual via the preview tools.

**Tech Stack:** Next.js (Pages Router), TypeScript, TailwindCSS, Radix UI (`@radix-ui/react-slider`, `Dialog`), lucide-react icons, framer-motion for the share-modal confetti, `lib/boost/constants.ts` for the slider steps. No new dependencies needed.

**Spec:** [docs/superpowers/specs/2026-05-21-debate-page-prototype-design.md](../specs/2026-05-21-debate-page-prototype-design.md)

**Commit policy for this plan:** This repo's house rule is "no auto commit or push — wait for the user to ask explicitly". The plan groups tasks into five phases; at the end of each phase, **ask the user before committing**. Do not commit between tasks within a phase.

---

## File Structure

Files this plan creates or modifies. Decomposition is one file per page-section component, matching `prototypes/nom-6/`.

**Create:**
```
pages/prototypes/debate.tsx                        — the page entry, query-param state, composition
prototypes/debate/components/index.ts              — barrel export
prototypes/debate/components/types.ts              — DebateData, Side, Speaker, Beneficiary, etc.
prototypes/debate/components/data.ts               — single static debate mock
prototypes/debate/components/sideTokens.ts         — red/blue gradient strings + payout math
prototypes/debate/components/SideRingAvatar.tsx    — gold-ring construction, recoloured by side
prototypes/debate/components/TopBar.tsx            — slim eyebrow + countdown chip
prototypes/debate/components/StickyMotionBar.tsx   — pinned one-line motion bar
prototypes/debate/components/HeroSection.tsx       — motion + tale-of-the-tape + VS + beneficiary pill
prototypes/debate/components/LivePotSection.tsx    — counters + split bar + hex stacks + status pill
prototypes/debate/components/BoostStakePanel.tsx   — slider + payout preview (inline panel)
prototypes/debate/components/BackASideSection.tsx  — two CTAs that open BoostStakePanel
prototypes/debate/components/PostStakeShareModal.tsx — auto-fires on ?staked=
prototypes/debate/components/HowMoneyMovesSection.tsx — 3-step diagram + 4 split chips
prototypes/debate/components/MotionInDepthSection.tsx — collapsible opening statements
prototypes/debate/components/PodcastsInConsiderationSection.tsx — carousel + 5% IF JUDGE badges
prototypes/debate/components/BackersWallSection.tsx — rotating hex avatars by side
prototypes/debate/components/MobileBottomBar.tsx   — two-up sticky bar with locked state

prototypes/debate/components/__tests__/sideTokens.test.ts — unit tests for payout math
```

**Modify:** none. (The `prototypes/` and `pages/prototypes/` directories already exist.)

---

## Phase 1 — Foundations (data, types, side primitives)

### Task 1: Scaffold directory, types, and mock data

**Files:**
- Create: `prototypes/debate/components/types.ts`
- Create: `prototypes/debate/components/data.ts`
- Create: `prototypes/debate/components/index.ts`

- [ ] **Step 1: Create the types file**

Write `prototypes/debate/components/types.ts`:

```typescript
export type Side = "A" | "B";

export interface Speaker {
  name: string;
  handle: string;            // includes leading "@"
  image: string;             // public-path image
  followers: number;
  stance: string;            // one-sentence stance line
  openingStatement: string;  // 2-4 short paragraphs, plain text
}

export interface Beneficiary {
  name: string;
  logoEmoji: string;         // placeholder logo for the prototype
  blurb: string;             // one-line description
}

export interface PodcastInConsideration {
  id: string;
  name: string;
  host: string;
  artEmoji: string;          // placeholder art for the prototype
  listenersText: string;     // e.g., "3.2M listeners"
  callingCount: number;      // # of people who've "called on" this host
}

export interface PayoutSplit {
  winnersPct: number;
  beneficiaryPct: number;
  podcasterPct: number;
  platformPct: number;
}

export interface RecentBacker {
  id: string;
  initials: string;          // for the hex avatar fallback
  side: Side;
  amountCents: number;
  whenLabel: string;         // "just now", "3m ago", etc.
}

export interface DebateData {
  id: string;
  motion: string;            // the question, 2 lines max
  motionContext: string;     // 2-3 sentence framing
  speakerA: Speaker;         // red corner
  speakerB: Speaker;         // blue corner
  potCentsA: number;
  potCentsB: number;
  backersCountA: number;
  backersCountB: number;
  beneficiary: Beneficiary;
  payout: PayoutSplit;
  podcastsInConsideration: PodcastInConsideration[];
  recentBackers: RecentBacker[];
  status: "open"; // pre-debate state — only one supported in this prototype
}
```

- [ ] **Step 2: Create the static mock data**

Write `prototypes/debate/components/data.ts`. Reuse the existing public-figure portraits in `/public/faces/` (Obama and Bush) so we don't need new image assets:

```typescript
import type { DebateData } from "./types";

export const debateData: DebateData = {
  id: "debate-1",
  motion: "Is open-source AI a national-security risk?",
  motionContext:
    "Two of the field's most prominent voices on opposite sides of the open-weights debate. One argues that openness is the safety net; the other, that frontier models need closed deployment.",
  speakerA: {
    name: "Yann LeCun",
    handle: "@ylecun",
    image: "/faces/obama.jpg", // placeholder portrait
    followers: 1_200_000,
    stance: "Says no — open weights are the safety net, not the threat.",
    openingStatement:
      "Open-source AI has been the engine of every safety advance the field has seen. Closing the weights doesn't make the technology safer — it concentrates power and slows the very research that surfaces real risks. The historical record is clear: open systems get audited, broken, and patched faster than closed ones.",
  },
  speakerB: {
    name: "Dario Amodei",
    handle: "@DarioAmodei",
    image: "/faces/bush.png", // placeholder portrait
    followers: 320_000,
    stance: "Says yes — frontier models need closed deployment.",
    openingStatement:
      "Frontier models are dual-use in a way that prior open-source projects weren't. Releasing weights for the strongest systems hands a capability boost to anyone who wants to abuse it, and we can't recall a model once it's published. Closed deployment buys us the time to build the safety and policy infrastructure that openness assumes already exists.",
  },
  potCentsA: 2_431_000,
  potCentsB: 1_894_000,
  backersCountA: 1042,
  backersCountB: 805,
  beneficiary: {
    name: "GiveDirectly",
    logoEmoji: "★",
    blurb: "Direct cash transfers to people living in extreme poverty.",
  },
  payout: {
    winnersPct: 70,
    beneficiaryPct: 20,
    podcasterPct: 5,
    platformPct: 5,
  },
  podcastsInConsideration: [
    { id: "lex", name: "Lex Fridman Podcast", host: "Lex Fridman", artEmoji: "🎙", listenersText: "3.2M listeners", callingCount: 1284 },
    { id: "dwarkesh", name: "Dwarkesh Patel", host: "Dwarkesh Patel", artEmoji: "🧠", listenersText: "420k listeners", callingCount: 967 },
    { id: "jre", name: "The Joe Rogan Experience", host: "Joe Rogan", artEmoji: "🔥", listenersText: "15M listeners", callingCount: 2011 },
    { id: "samharris", name: "Making Sense", host: "Sam Harris", artEmoji: "🧪", listenersText: "1.8M listeners", callingCount: 540 },
    { id: "ezra", name: "The Ezra Klein Show", host: "Ezra Klein", artEmoji: "📰", listenersText: "1.1M listeners", callingCount: 318 },
  ],
  recentBackers: [
    { id: "b1", initials: "JM", side: "A", amountCents: 5000, whenLabel: "just now" },
    { id: "b2", initials: "AK", side: "B", amountCents: 2500, whenLabel: "1m ago" },
    { id: "b3", initials: "RS", side: "A", amountCents: 10000, whenLabel: "4m ago" },
    { id: "b4", initials: "TL", side: "B", amountCents: 5000, whenLabel: "6m ago" },
    { id: "b5", initials: "MP", side: "A", amountCents: 2500, whenLabel: "8m ago" },
    { id: "b6", initials: "EV", side: "A", amountCents: 5000, whenLabel: "12m ago" },
    { id: "b7", initials: "QN", side: "B", amountCents: 25000, whenLabel: "14m ago" },
    { id: "b8", initials: "HC", side: "B", amountCents: 2500, whenLabel: "21m ago" },
  ],
  status: "open",
};
```

- [ ] **Step 3: Create the barrel index**

Write `prototypes/debate/components/index.ts`:

```typescript
export * from "./types";
export * from "./data";
export * from "./sideTokens";

export { SideRingAvatar } from "./SideRingAvatar";
export { TopBar } from "./TopBar";
export { StickyMotionBar } from "./StickyMotionBar";
export { HeroSection } from "./HeroSection";
export { LivePotSection } from "./LivePotSection";
export { BoostStakePanel } from "./BoostStakePanel";
export { BackASideSection } from "./BackASideSection";
export { PostStakeShareModal } from "./PostStakeShareModal";
export { HowMoneyMovesSection } from "./HowMoneyMovesSection";
export { MotionInDepthSection } from "./MotionInDepthSection";
export { PodcastsInConsiderationSection } from "./PodcastsInConsiderationSection";
export { BackersWallSection } from "./BackersWallSection";
export { MobileBottomBar } from "./MobileBottomBar";
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS — the barrel re-exports components that don't yet exist will be added in later tasks. To avoid premature errors, **comment out** the component exports in `index.ts` until each is created, uncommenting one line at a time as you add the component. (i.e., on this first pass, leave only the three `export *` lines uncommented.)

After this step, the barrel should be:
```typescript
export * from "./types";
export * from "./data";
// component exports added as files are created in later tasks
```

The `sideTokens` re-export will be added when Task 3 creates the file.

---

### Task 2: Side tokens and payout math

**Files:**
- Create: `prototypes/debate/components/sideTokens.ts`
- Create: `prototypes/debate/components/__tests__/sideTokens.test.ts`

- [ ] **Step 1: Write the failing test**

Write `prototypes/debate/components/__tests__/sideTokens.test.ts`:

```typescript
import { describe, expect, it } from "@jest/globals";
import {
  estimateReturn,
  formatUsdFromCents,
  sideGradient,
  sideHexColor,
  splitPercent,
} from "../sideTokens";

describe("sideGradient", () => {
  it("returns red gradient for side A", () => {
    expect(sideGradient("A")).toBe("linear-gradient(135deg, #fb7185, #e11d48, #9f1239)");
  });
  it("returns blue gradient for side B", () => {
    expect(sideGradient("B")).toBe("linear-gradient(135deg, #60a5fa, #2563eb, #1e3a8a)");
  });
});

describe("sideHexColor", () => {
  it("returns red mid-tone for A", () => {
    expect(sideHexColor("A")).toBe("#e11d48");
  });
  it("returns blue mid-tone for B", () => {
    expect(sideHexColor("B")).toBe("#2563eb");
  });
});

describe("splitPercent", () => {
  it("returns 50/50 when pots are equal", () => {
    expect(splitPercent(1000, 1000)).toEqual({ a: 50, b: 50 });
  });
  it("rounds to whole percentages", () => {
    expect(splitPercent(2431000, 1894000)).toEqual({ a: 56, b: 44 });
  });
  it("returns 50/50 when both pots are 0", () => {
    expect(splitPercent(0, 0)).toEqual({ a: 50, b: 50 });
  });
});

describe("formatUsdFromCents", () => {
  it("formats $24,310 with no decimals", () => {
    expect(formatUsdFromCents(2_431_000)).toBe("$24,310");
  });
  it("handles zero", () => {
    expect(formatUsdFromCents(0)).toBe("$0");
  });
});

describe("estimateReturn", () => {
  // Pot A = $24,310, Pot B = $18,940. User stakes $25 on A.
  // If A wins, the winners' share is winnersPct * potB = 0.70 * 18940 = $13,258
  // pro-rata to a $25 stake out of (24310 + 25) = $13,258 * (25 / 24335) = $13.62
  // Total return = $25 (stake back) + $13.62 = $38.62 → round to $39.
  it("returns stake + pro-rata share of losing pot for chosen side", () => {
    const result = estimateReturn({
      stakeUsd: 25,
      pickedSide: "A",
      potUsdA: 24310,
      potUsdB: 18940,
      winnersPct: 70,
    });
    expect(result).toBe(39);
  });
  it("returns the stake when there is nothing on the other side", () => {
    const result = estimateReturn({
      stakeUsd: 25,
      pickedSide: "A",
      potUsdA: 1000,
      potUsdB: 0,
      winnersPct: 70,
    });
    expect(result).toBe(25);
  });
});
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx jest prototypes/debate/components/__tests__/sideTokens.test.ts`
Expected: FAIL — module `../sideTokens` not found.

- [ ] **Step 3: Write the implementation**

Write `prototypes/debate/components/sideTokens.ts`:

```typescript
import type { Side } from "./types";

const RED_GRADIENT = "linear-gradient(135deg, #fb7185, #e11d48, #9f1239)";
const BLUE_GRADIENT = "linear-gradient(135deg, #60a5fa, #2563eb, #1e3a8a)";

export function sideGradient(side: Side): string {
  return side === "A" ? RED_GRADIENT : BLUE_GRADIENT;
}

export function sideHexColor(side: Side): string {
  return side === "A" ? "#e11d48" : "#2563eb";
}

export function sideLabel(side: Side): "red" | "blue" {
  return side === "A" ? "red" : "blue";
}

export function splitPercent(potCentsA: number, potCentsB: number): { a: number; b: number } {
  const total = potCentsA + potCentsB;
  if (total <= 0) return { a: 50, b: 50 };
  const a = Math.round((potCentsA / total) * 100);
  return { a, b: 100 - a };
}

export function formatUsdFromCents(cents: number): string {
  const dollars = Math.round(cents / 100);
  return `$${dollars.toLocaleString("en-US")}`;
}

export interface EstimateReturnArgs {
  stakeUsd: number;
  pickedSide: Side;
  potUsdA: number;
  potUsdB: number;
  winnersPct: number; // 70 by default
}

/**
 * Estimate dollars a $stakeUsd backer would receive if their picked side wins.
 * Returns rounded integer dollars.
 *   - Stake is always returned to the backer.
 *   - On top: backer's share of (winnersPct% of the losing pot), pro-rata to their stake
 *     inside the (winning-pot + stake) total.
 */
export function estimateReturn(args: EstimateReturnArgs): number {
  const { stakeUsd, pickedSide, potUsdA, potUsdB, winnersPct } = args;
  const winningPot = pickedSide === "A" ? potUsdA : potUsdB;
  const losingPot = pickedSide === "A" ? potUsdB : potUsdA;
  if (losingPot <= 0) return stakeUsd;
  const winnersPool = losingPot * (winnersPct / 100);
  const proRata = (stakeUsd / (winningPot + stakeUsd)) * winnersPool;
  return Math.round(stakeUsd + proRata);
}
```

- [ ] **Step 4: Run the test to confirm it passes**

Run: `npx jest prototypes/debate/components/__tests__/sideTokens.test.ts`
Expected: PASS — all 9 tests green.

- [ ] **Step 5: Re-enable the `sideTokens` export in the barrel**

Edit `prototypes/debate/components/index.ts` to add (or uncomment) the line:
```typescript
export * from "./sideTokens";
```

- [ ] **Step 6: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

---

### Task 3: `SideRingAvatar` — gold-ring construction, recoloured

**Files:**
- Create: `prototypes/debate/components/SideRingAvatar.tsx`
- Modify: `prototypes/debate/components/index.ts` (uncomment the export)

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/SideRingAvatar.tsx`. The DOM shape mirrors the gold-ring pattern from `components/nomination/HeroSection.tsx` exactly — only the gradient colour changes:

```tsx
"use client";

import React from "react";
import Image from "next/image";
import type { Side } from "./types";
import { sideGradient } from "./sideTokens";

interface SideRingAvatarProps {
  side: Side;
  src: string;
  alt: string;
  /** Pixel size of the outer ring. Defaults to 180 (hero scale). */
  size?: number;
  /** Optional className applied to the outer wrapper. */
  className?: string;
  /** When true, adds a soft pulsing glow halo behind the ring. */
  glow?: boolean;
}

/**
 * Speaker avatar that mirrors the gold-ring construction (gradient outer →
 * inner dark spacer → image), recoloured by debate side.
 *   - side="A" → red corner gradient
 *   - side="B" → blue corner gradient
 */
export function SideRingAvatar({
  side,
  src,
  alt,
  size = 180,
  className = "",
  glow = true,
}: SideRingAvatarProps) {
  const gradient = sideGradient(side);
  const glowColor =
    side === "A" ? "rgba(225,29,72,0.45)" : "rgba(37,99,235,0.45)";

  return (
    <div
      className={`relative ${className}`}
      style={{ width: size, height: size }}
    >
      {glow && (
        <>
          <div
            className="absolute -inset-3 rounded-full opacity-50 blur-xl animate-pulse pointer-events-none"
            style={{ background: gradient }}
          />
          <div
            className="absolute -inset-2 rounded-full opacity-40 blur-lg pointer-events-none"
            style={{ background: gradient, animationDelay: "150ms" }}
          />
        </>
      )}
      <div
        className="absolute inset-0 rounded-full p-[3px]"
        style={{ background: gradient, boxShadow: `0 0 40px ${glowColor}` }}
      >
        <div className="w-full h-full rounded-full bg-white dark:bg-[#090909] p-[4px]">
          <Image
            src={src}
            alt={alt}
            width={size}
            height={size}
            className="w-full h-full object-cover rounded-full"
          />
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Wire into the barrel**

In `prototypes/debate/components/index.ts`, ensure this line exists (uncomment or add):
```typescript
export { SideRingAvatar } from "./SideRingAvatar";
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

---

## Phase 2 — Hero (top bar, sticky motion bar, the Tale of the Tape)

### Task 4: `TopBar` — eyebrow + countdown chip

**Files:**
- Create: `prototypes/debate/components/TopBar.tsx`
- Modify: `prototypes/debate/components/index.ts`

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/TopBar.tsx`:

```tsx
"use client";

import React from "react";
import { Zap } from "lucide-react";

interface TopBarProps {
  /** Countdown chip copy, e.g. "Locks at debate start" or "Locks in 4d 12h". */
  lockLabel?: string;
}

export function TopBar({ lockLabel = "Locks at debate start" }: TopBarProps) {
  return (
    <div className="sticky top-0 z-30 w-full border-b border-amber-500/20 bg-gradient-to-r from-neutral-950 via-black to-neutral-950">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-400">
          <Zap className="h-3.5 w-3.5" aria-hidden />
          Official Debate · Open for Backing
        </div>
        <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-500">
          {lockLabel}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Wire into the barrel**

Uncomment `export { TopBar } from "./TopBar";` in `index.ts`.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

---

### Task 5: `StickyMotionBar` — pinned motion under the top bar

**Files:**
- Create: `prototypes/debate/components/StickyMotionBar.tsx`
- Modify: `prototypes/debate/components/index.ts`

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/StickyMotionBar.tsx`:

```tsx
"use client";

import React from "react";

interface StickyMotionBarProps {
  motion: string;
}

export function StickyMotionBar({ motion }: StickyMotionBarProps) {
  return (
    <div className="sticky top-[44px] z-20 w-full border-b border-neutral-900 bg-neutral-950/90 backdrop-blur">
      <div className="mx-auto max-w-6xl px-6 py-2.5">
        <p className="font-author text-sm italic text-neutral-400">
          <span className="mr-2 text-neutral-600">Motion ·</span>
          {motion}
        </p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Wire into the barrel**

Uncomment `export { StickyMotionBar } from "./StickyMotionBar";`.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

---

### Task 6: `HeroSection` — motion + tale of the tape + VS + beneficiary

**Files:**
- Create: `prototypes/debate/components/HeroSection.tsx`
- Modify: `prototypes/debate/components/index.ts`

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/HeroSection.tsx`:

```tsx
"use client";

import React from "react";
import { Star } from "lucide-react";
import type { DebateData } from "./types";
import { SideRingAvatar } from "./SideRingAvatar";

interface HeroSectionProps {
  data: DebateData;
}

function followersLabel(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
  return `${n}`;
}

export function HeroSection({ data }: HeroSectionProps) {
  const { motion, speakerA, speakerB, beneficiary } = data;
  return (
    <section className="px-6 py-12 text-center">
      {/* Motion — the page's largest single element */}
      <h1 className="font-author mx-auto max-w-4xl text-4xl font-bold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
        {motion}
      </h1>

      {/* Versus line — secondary headline */}
      <p className="font-author mt-6 text-xl italic text-neutral-400 sm:text-2xl">
        {speakerA.name} &nbsp;vs&nbsp; {speakerB.name}
      </p>

      {/* Tale of the tape */}
      <div className="mt-10 flex items-center justify-center gap-6 sm:gap-10">
        {/* Speaker A — red corner */}
        <div className="flex max-w-[260px] flex-col items-center">
          <SideRingAvatar side="A" src={speakerA.image} alt={speakerA.name} size={180} />
          <div className="mt-5 text-xl font-bold text-white">{speakerA.name}</div>
          <div className="mt-1 text-sm leading-snug text-neutral-400">
            {speakerA.stance}
          </div>
          <div className="mt-2 text-xs text-neutral-600">
            {speakerA.handle} · {followersLabel(speakerA.followers)}
          </div>
        </div>

        {/* VS centerpiece */}
        <div
          className="font-author select-none text-5xl font-black italic text-amber-400 sm:text-6xl"
          style={{ textShadow: "0 0 28px rgba(251,191,36,0.4)" }}
        >
          VS
        </div>

        {/* Speaker B — blue corner */}
        <div className="flex max-w-[260px] flex-col items-center">
          <SideRingAvatar side="B" src={speakerB.image} alt={speakerB.name} size={180} />
          <div className="mt-5 text-xl font-bold text-white">{speakerB.name}</div>
          <div className="mt-1 text-sm leading-snug text-neutral-400">
            {speakerB.stance}
          </div>
          <div className="mt-2 text-xs text-neutral-600">
            {speakerB.handle} · {followersLabel(speakerB.followers)}
          </div>
        </div>
      </div>

      {/* Beneficiary pill */}
      <div className="mt-8 inline-flex items-center gap-2 rounded-full border border-amber-400 bg-neutral-900 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-400">
        <Star className="h-3 w-3" aria-hidden />
        Playing for · {beneficiary.name}
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Wire into the barrel and a stub page so we can preview**

Uncomment `export { HeroSection } from "./HeroSection";` in `index.ts`.

Create a stub page at `pages/prototypes/debate.tsx` for incremental preview:

```tsx
import React from "react";
import { debateData, HeroSection, TopBar, StickyMotionBar } from "@/prototypes/debate/components";

export default function DebatePrototypePage() {
  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      <TopBar />
      <StickyMotionBar motion={debateData.motion} />
      <main className="mx-auto max-w-6xl">
        <HeroSection data={debateData} />
      </main>
    </div>
  );
}
```

- [ ] **Step 3: Verify visually**

Start the dev server (if not running) using `preview_start`, then navigate to `/prototypes/debate`. Take a `preview_screenshot` of the page. Confirm:
- The motion is the largest type on the page (above the speaker names).
- Speaker A has a red ring; Speaker B has a blue ring. Both rings have the same construction as the gold ring (gradient outer + dark inner spacer + image).
- A glowing italic "VS" sits between them.
- The amber "Playing for · GiveDirectly" pill is below the tale of the tape.

If anything looks off, fix and re-screenshot before moving on.

---

**Phase 2 checkpoint:** ask the user whether to commit Phase 1 + Phase 2 together before moving on (this repo's house rule is no auto-commit). Suggested commit message:
```
feat(prototype): scaffold debate page hero (BLD-<TBD>)
```

---

## Phase 3 — Live Pot, Back a Side, Post-Stake Share Modal

### Task 7: `LivePotSection` — counters, split bar, hex stacks, status pill

**Files:**
- Create: `prototypes/debate/components/LivePotSection.tsx`
- Modify: `prototypes/debate/components/index.ts`
- Modify: `pages/prototypes/debate.tsx` (compose new section)

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/LivePotSection.tsx`:

```tsx
"use client";

import React from "react";
import { CircleDot } from "lucide-react";
import type { DebateData } from "./types";
import { formatUsdFromCents, splitPercent } from "./sideTokens";

interface LivePotSectionProps {
  data: DebateData;
}

function HexAvatar({ side }: { side: "A" | "B" }) {
  const fill = side === "A" ? "#fb7185" : "#60a5fa";
  return (
    <div
      className="-mr-1.5 h-6 w-[22px]"
      style={{
        background: fill,
        clipPath:
          "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)",
      }}
    />
  );
}

export function LivePotSection({ data }: LivePotSectionProps) {
  const { potCentsA, potCentsB, backersCountA, backersCountB, speakerA, speakerB } = data;
  const total = potCentsA + potCentsB;
  const { a: pctA, b: pctB } = splitPercent(potCentsA, potCentsB);

  return (
    <section className="border-t border-neutral-900 px-6 py-10">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-600">Live Pot</div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        {formatUsdFromCents(total)} on the line
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        {backersCountA + backersCountB} backers across both sides. Pot snapshot updates live.
      </p>

      <div className="mt-5 flex flex-col gap-4 sm:flex-row">
        <div className="flex-1 rounded-xl border-l-[3px] border-rose-600 bg-neutral-900/60 p-5">
          <div className="text-xs uppercase tracking-[0.1em] text-neutral-500">
            Backing {speakerA.name.split(" ")[0]}
          </div>
          <div className="mt-1 text-3xl font-extrabold tabular-nums text-white sm:text-4xl">
            {formatUsdFromCents(potCentsA)}
          </div>
          <div className="mt-2 text-sm text-neutral-400">{backersCountA.toLocaleString()} backers</div>
          <div className="mt-3 flex">
            {Array.from({ length: 7 }).map((_, i) => (
              <HexAvatar key={i} side="A" />
            ))}
          </div>
        </div>

        <div className="flex-1 rounded-xl border-l-[3px] border-blue-600 bg-neutral-900/60 p-5">
          <div className="text-xs uppercase tracking-[0.1em] text-neutral-500">
            Backing {speakerB.name.split(" ")[0]}
          </div>
          <div className="mt-1 text-3xl font-extrabold tabular-nums text-white sm:text-4xl">
            {formatUsdFromCents(potCentsB)}
          </div>
          <div className="mt-2 text-sm text-neutral-400">{backersCountB.toLocaleString()} backers</div>
          <div className="mt-3 flex">
            {Array.from({ length: 6 }).map((_, i) => (
              <HexAvatar key={i} side="B" />
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 flex h-3.5 overflow-hidden rounded-full">
        <div
          className="flex items-center pl-3 text-[11px] font-bold text-white"
          style={{
            background: "linear-gradient(90deg, #e11d48, #fb7185)",
            flex: pctA,
          }}
        >
          {pctA}% · {speakerA.name.split(" ")[0]}
        </div>
        <div
          className="flex items-center justify-end pr-3 text-[11px] font-bold text-white"
          style={{
            background: "linear-gradient(90deg, #60a5fa, #2563eb)",
            flex: pctB,
          }}
        >
          {speakerB.name.split(" ")[0]} · {pctB}%
        </div>
      </div>

      <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-950 px-3 py-1.5 text-xs text-emerald-300">
        <CircleDot className="h-3 w-3" aria-hidden />
        Open for backing · locks at debate start
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Wire into the barrel and the page**

Uncomment `export { LivePotSection } from "./LivePotSection";` in `index.ts`.

Update `pages/prototypes/debate.tsx`:

```tsx
import React from "react";
import {
  debateData,
  HeroSection,
  LivePotSection,
  StickyMotionBar,
  TopBar,
} from "@/prototypes/debate/components";

export default function DebatePrototypePage() {
  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      <TopBar />
      <StickyMotionBar motion={debateData.motion} />
      <main className="mx-auto max-w-6xl">
        <HeroSection data={debateData} />
        <LivePotSection data={debateData} />
      </main>
    </div>
  );
}
```

- [ ] **Step 3: Verify visually**

`preview_screenshot` `/prototypes/debate`. Confirm the live pot section renders below the hero: two coloured cards, a red/blue split bar showing 56/44, and the green "Open for backing" pill.

---

### Task 8: `BoostStakePanel` — slider + live payout preview

**Files:**
- Create: `prototypes/debate/components/BoostStakePanel.tsx`
- Modify: `prototypes/debate/components/index.ts`

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/BoostStakePanel.tsx`. It reuses the Radix slider exactly the way `NominationBoostCard` does, and shows a live payout preview using `estimateReturn`:

```tsx
"use client";

import React, { useState } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { ArrowRight } from "lucide-react";
import { BOOST_AMOUNT_STEPS_USD, BOOST_DEFAULT_INDEX } from "@/lib/boost/constants";
import type { DebateData, Side } from "./types";
import { estimateReturn, sideGradient } from "./sideTokens";

const STEPS = BOOST_AMOUNT_STEPS_USD as readonly number[];

interface BoostStakePanelProps {
  data: DebateData;
  side: Side;
  onConfirm: (amountUsd: number) => void;
  onCancel: () => void;
}

export function BoostStakePanel({ data, side, onConfirm, onCancel }: BoostStakePanelProps) {
  const [stepIndex, setStepIndex] = useState<number>(
    BOOST_DEFAULT_INDEX >= 0 ? BOOST_DEFAULT_INDEX : 0
  );
  const amountUsd = STEPS[stepIndex] ?? STEPS[0];
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  const potUsdA = data.potCentsA / 100;
  const potUsdB = data.potCentsB / 100;
  const projectedReturn = estimateReturn({
    stakeUsd: amountUsd,
    pickedSide: side,
    potUsdA,
    potUsdB,
    winnersPct: data.payout.winnersPct,
  });
  const gradient = sideGradient(side);

  return (
    <div
      className="rounded-2xl border border-neutral-800 bg-neutral-900/80 p-6"
      style={{ boxShadow: `0 0 0 1px ${side === "A" ? "rgba(225,29,72,0.25)" : "rgba(37,99,235,0.25)"}` }}
    >
      <div className="flex items-baseline justify-between">
        <div className="text-sm font-semibold text-white">
          Backing <span className="text-white">{speaker.name}</span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-neutral-500 hover:text-neutral-300"
        >
          Change side
        </button>
      </div>

      <div className="mt-4 text-5xl font-extrabold tabular-nums text-white">
        ${amountUsd}
      </div>

      <SliderPrimitive.Root
        value={[stepIndex]}
        onValueChange={(v) => setStepIndex(v[0] ?? 0)}
        min={0}
        max={STEPS.length - 1}
        step={1}
        className="relative mt-5 flex h-5 w-full touch-none select-none items-center"
      >
        <SliderPrimitive.Track className="relative h-1.5 grow rounded-full bg-neutral-800">
          <SliderPrimitive.Range
            className="absolute h-full rounded-full"
            style={{ background: gradient }}
          />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label="Stake amount"
          className="block h-5 w-5 rounded-full border-2 border-white shadow"
          style={{ background: gradient }}
        />
      </SliderPrimitive.Root>

      <div className="mt-4 rounded-lg bg-neutral-950 p-4 text-sm">
        <div className="text-neutral-400">
          If {speaker.name.split(" ")[0]} wins, your <span className="font-semibold text-white">${amountUsd}</span> stake returns roughly{" "}
          <span className="font-bold text-emerald-300">${projectedReturn}</span>.
        </div>
        <div className="mt-1 text-xs text-neutral-600">
          Estimate based on the current pot. Final payout updates as more backers come in.
        </div>
      </div>

      <button
        type="button"
        onClick={() => onConfirm(amountUsd)}
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-base font-bold text-white"
        style={{ background: gradient }}
      >
        Lock in ${amountUsd} for {speaker.name.split(" ")[0]}
        <ArrowRight className="h-4 w-4" />
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Wire into the barrel**

Uncomment `export { BoostStakePanel } from "./BoostStakePanel";`.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: PASS.

---

### Task 9: `BackASideSection` — two CTAs + inline panel + locked state

**Files:**
- Create: `prototypes/debate/components/BackASideSection.tsx`
- Modify: `prototypes/debate/components/index.ts`
- Modify: `pages/prototypes/debate.tsx`

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/BackASideSection.tsx`:

```tsx
"use client";

import React, { useState } from "react";
import { Lock } from "lucide-react";
import type { DebateData, Side } from "./types";
import { estimateReturn, sideGradient } from "./sideTokens";
import { BoostStakePanel } from "./BoostStakePanel";

interface BackASideSectionProps {
  data: DebateData;
  committedSide: Side | null;
  onConfirmStake: (side: Side, amountUsd: number) => void;
}

function SideCta({
  data,
  side,
  onClick,
}: {
  data: DebateData;
  side: Side;
  onClick: () => void;
}) {
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  const gradient = sideGradient(side);
  const potUsdA = data.potCentsA / 100;
  const potUsdB = data.potCentsB / 100;
  const estimated = estimateReturn({
    stakeUsd: 25,
    pickedSide: side,
    potUsdA,
    potUsdB,
    winnersPct: data.payout.winnersPct,
  });

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex-1 rounded-2xl px-6 py-7 text-center text-white shadow-lg transition hover:brightness-110"
      style={{
        background: gradient,
        boxShadow:
          side === "A"
            ? "0 8px 32px rgba(225,29,72,0.4)"
            : "0 8px 32px rgba(37,99,235,0.4)",
      }}
    >
      <div className="text-xl font-extrabold sm:text-2xl">Back {speaker.name.split(" ")[0]}</div>
      <div className="mt-1.5 text-xs font-medium opacity-90">
        $25 stake · est. return ~${estimated} if {speaker.name.split(" ")[0]} wins
      </div>
    </button>
  );
}

function LockedCard({
  data,
  side,
  onAddMore,
}: {
  data: DebateData;
  side: Side;
  onAddMore: () => void;
}) {
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  const otherSpeaker = side === "A" ? data.speakerB : data.speakerA;
  const gradient = sideGradient(side);

  return (
    <div className="flex flex-col gap-4 sm:flex-row">
      <div
        className="flex-1 rounded-2xl px-6 py-7 text-white"
        style={{ background: gradient, boxShadow: "0 8px 32px rgba(0,0,0,0.4)" }}
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] opacity-90">
          <Lock className="h-3 w-3" />
          Locked in for {speaker.name.split(" ")[0]}
        </div>
        <div className="mt-2 text-xl font-extrabold">
          You're backing {speaker.name}.
        </div>
        <button
          type="button"
          onClick={onAddMore}
          className="mt-4 inline-flex rounded-lg bg-white/15 px-3 py-1.5 text-sm font-semibold backdrop-blur hover:bg-white/25"
        >
          + Add more
        </button>
      </div>
      <div className="flex-1 cursor-not-allowed rounded-2xl border border-neutral-800 bg-neutral-900/40 px-6 py-7 text-center opacity-60">
        <div className="text-base font-semibold text-neutral-400">
          {otherSpeaker.name.split(" ")[0]} side locked — can't switch sides
        </div>
      </div>
    </div>
  );
}

export function BackASideSection({ data, committedSide, onConfirmStake }: BackASideSectionProps) {
  const [openPanelSide, setOpenPanelSide] = useState<Side | null>(null);

  return (
    <section className="border-t border-neutral-900 px-6 py-10">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-600">Pick your corner</div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        Put your money where your mind is.
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        One side only — once you back, you're locked in. Win, and you take a share of the other side's pot.
      </p>

      <div className="mt-6">
        {committedSide ? (
          <LockedCard data={data} side={committedSide} onAddMore={() => setOpenPanelSide(committedSide)} />
        ) : openPanelSide ? (
          <BoostStakePanel
            data={data}
            side={openPanelSide}
            onConfirm={(amountUsd) => {
              onConfirmStake(openPanelSide, amountUsd);
              setOpenPanelSide(null);
            }}
            onCancel={() => setOpenPanelSide(null)}
          />
        ) : (
          <div className="flex flex-col gap-4 sm:flex-row">
            <SideCta data={data} side="A" onClick={() => setOpenPanelSide("A")} />
            <SideCta data={data} side="B" onClick={() => setOpenPanelSide("B")} />
          </div>
        )}
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Wire into the barrel and the page**

Uncomment `export { BackASideSection } from "./BackASideSection";`.

Update `pages/prototypes/debate.tsx` to manage the `committedSide` state and accept the `?staked=` query param. (PostStakeShareModal wiring comes in Task 10 — for now just route the confirm into a local state setter.)

```tsx
import React, { useState, useEffect } from "react";
import { useRouter } from "next/router";
import {
  BackASideSection,
  debateData,
  HeroSection,
  LivePotSection,
  StickyMotionBar,
  TopBar,
} from "@/prototypes/debate/components";
import type { Side } from "@/prototypes/debate/components";

export default function DebatePrototypePage() {
  const router = useRouter();
  const [committedSide, setCommittedSide] = useState<Side | null>(null);

  useEffect(() => {
    const staked = router.query.staked;
    if (staked === "A" || staked === "B") {
      setCommittedSide(staked);
    }
  }, [router.query.staked]);

  const handleConfirmStake = (side: Side, _amountUsd: number) => {
    void router.replace({ pathname: router.pathname, query: { staked: side } }, undefined, { shallow: true });
    setCommittedSide(side);
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      <TopBar />
      <StickyMotionBar motion={debateData.motion} />
      <main className="mx-auto max-w-6xl">
        <HeroSection data={debateData} />
        <LivePotSection data={debateData} />
        <BackASideSection
          data={debateData}
          committedSide={committedSide}
          onConfirmStake={handleConfirmStake}
        />
      </main>
    </div>
  );
}
```

- [ ] **Step 3: Verify visually**

Take a `preview_screenshot` at `/prototypes/debate`. Confirm two red/blue CTAs are visible side by side.

Click the red CTA (`preview_click` selector `text="Back Yann"`). Confirm the inline stake panel appears with the slider, payout preview, and "Lock in $X for Yann" button.

Click "Lock in" (`preview_click` selector `text=Lock in`). Confirm the page switches to the locked-card state: red card on the left says "Locked in for Yann · + Add more", blue card on the right dims and reads "Dario side locked — can't switch sides". URL should now have `?staked=A`.

Reload the page (`preview_eval` → `window.location.reload()`). Confirm the locked state persists because of the `?staked=A` query param.

---

### Task 10: `PostStakeShareModal` — auto-fires on `?staked=`

**Files:**
- Create: `prototypes/debate/components/PostStakeShareModal.tsx`
- Modify: `prototypes/debate/components/index.ts`
- Modify: `pages/prototypes/debate.tsx`

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/PostStakeShareModal.tsx`. Uses the existing `Dialog` primitive (`components/ui/dialog`) and framer-motion for a small confetti burst:

```tsx
"use client";

import React, { useMemo } from "react";
import { Copy, Download, X } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { DebateData, Side } from "./types";
import { SideRingAvatar } from "./SideRingAvatar";
import { sideGradient } from "./sideTokens";

interface PostStakeShareModalProps {
  data: DebateData;
  open: boolean;
  side: Side | null;
  onClose: () => void;
}

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 40 }).map((_, i) => ({
        id: i,
        left: Math.random() * 100,
        delay: Math.random() * 0.6,
        color: i % 2 === 0 ? "#fb7185" : "#60a5fa",
        rotate: Math.random() * 360,
      })),
    []
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="absolute -top-4 block h-2 w-1.5 animate-[fall_1.6s_ease-in_forwards]"
          style={{
            left: `${p.left}%`,
            background: p.color,
            transform: `rotate(${p.rotate}deg)`,
            animationDelay: `${p.delay}s`,
          }}
        />
      ))}
      <style jsx>{`
        @keyframes fall {
          0% {
            transform: translateY(0) rotate(0deg);
            opacity: 1;
          }
          100% {
            transform: translateY(420px) rotate(720deg);
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}

export function PostStakeShareModal({ data, open, side, onClose }: PostStakeShareModalProps) {
  if (!side) return null;
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  const gradient = sideGradient(side);
  const shareUrl = `https://dlogos.com/prototypes/debate?side=${side}`;
  const shareCopy = `I'm backing ${speaker.name} · ${data.motion} · pot is growing → ${shareUrl}`;
  const onX = () =>
    window.open(
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareCopy)}`,
      "_blank",
      "noopener,noreferrer"
    );
  const onCopy = () => {
    void navigator.clipboard.writeText(shareUrl);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="relative max-w-md overflow-hidden border-neutral-800 bg-neutral-950 p-0 text-white">
        <Confetti />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 z-10 rounded-full p-1 text-neutral-500 hover:bg-neutral-800 hover:text-neutral-200"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative px-6 pt-8">
          <div className="flex items-center justify-center">
            <SideRingAvatar side={side} src={speaker.image} alt={speaker.name} size={120} glow />
          </div>
          <div className="mt-4 text-center text-xs font-semibold uppercase tracking-[0.18em]" style={{ color: side === "A" ? "#fb7185" : "#60a5fa" }}>
            You're backing
          </div>
          <h2 className="mt-1 text-center text-2xl font-extrabold text-white">{speaker.name}</h2>
          <p className="mt-2 text-center font-author text-base italic text-neutral-400">
            {data.motion}
          </p>
        </div>

        {/* Share-card preview */}
        <div className="mx-6 mt-6 rounded-xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 flex-shrink-0 rounded-full" style={{ background: gradient }} />
            <div className="flex-1 text-left">
              <div className="text-xs uppercase tracking-[0.14em] text-neutral-500">Share card preview</div>
              <div className="text-sm font-semibold text-white">
                {speaker.name} · backed by you
              </div>
              <div className="text-xs text-neutral-500">{data.motion}</div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2 px-6 pb-6">
          <button
            type="button"
            onClick={onX}
            className="rounded-lg bg-neutral-800 px-3 py-2.5 text-xs font-semibold text-white hover:bg-neutral-700"
          >
            Post on X
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="flex items-center justify-center gap-1 rounded-lg bg-neutral-800 px-3 py-2.5 text-xs font-semibold text-white hover:bg-neutral-700"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy link
          </button>
          <button
            type="button"
            disabled
            className="flex items-center justify-center gap-1 rounded-lg bg-neutral-900 px-3 py-2.5 text-xs font-semibold text-neutral-500"
            title="Mock — image generation out of scope for the prototype"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
        </div>

        <div className="px-6 pb-6 text-center text-[11px] text-neutral-600">
          Rally your side — refer 3 friends and we'll match $5 to your stake. <span className="opacity-60">(placeholder)</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Wire into the page and barrel**

Uncomment `export { PostStakeShareModal } from "./PostStakeShareModal";` in `index.ts`.

Update `pages/prototypes/debate.tsx` so a fresh stake auto-opens the modal, and so the modal can be re-opened from the URL (`?staked=`) too:

```tsx
import React, { useState, useEffect } from "react";
import { useRouter } from "next/router";
import {
  BackASideSection,
  debateData,
  HeroSection,
  LivePotSection,
  PostStakeShareModal,
  StickyMotionBar,
  TopBar,
} from "@/prototypes/debate/components";
import type { Side } from "@/prototypes/debate/components";

export default function DebatePrototypePage() {
  const router = useRouter();
  const [committedSide, setCommittedSide] = useState<Side | null>(null);
  const [shareSide, setShareSide] = useState<Side | null>(null);

  useEffect(() => {
    const staked = router.query.staked;
    if (staked === "A" || staked === "B") {
      setCommittedSide(staked);
      setShareSide(staked);
    }
  }, [router.query.staked]);

  const handleConfirmStake = (side: Side, _amountUsd: number) => {
    void router.replace({ pathname: router.pathname, query: { staked: side } }, undefined, { shallow: true });
    setCommittedSide(side);
    setShareSide(side);
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100">
      <TopBar />
      <StickyMotionBar motion={debateData.motion} />
      <main className="mx-auto max-w-6xl">
        <HeroSection data={debateData} />
        <LivePotSection data={debateData} />
        <BackASideSection
          data={debateData}
          committedSide={committedSide}
          onConfirmStake={handleConfirmStake}
        />
      </main>
      <PostStakeShareModal
        data={debateData}
        open={shareSide !== null}
        side={shareSide}
        onClose={() => setShareSide(null)}
      />
    </div>
  );
}
```

- [ ] **Step 3: Verify visually**

Navigate to `/prototypes/debate?staked=A`. `preview_screenshot` and confirm the modal opens automatically with red-ring avatar, motion in italics, share-card preview, three share buttons (Post on X, Copy link, Download). Dismiss with the X. Page underneath should show the "Locked in for Yann" card.

Navigate to `/prototypes/debate?staked=B`. Confirm the modal switches to the blue-ring variant for Dario.

Navigate to `/prototypes/debate` (no param), click "Back Yann", click "Lock in", confirm the modal also auto-fires on a fresh stake confirmation.

---

**Phase 3 checkpoint:** ask the user whether to commit Phase 3 before moving on.

---

## Phase 4 — Money Flow + Venues

### Task 11: `HowMoneyMovesSection` — 3-step diagram + 4 split chips

**Files:**
- Create: `prototypes/debate/components/HowMoneyMovesSection.tsx`
- Modify: `prototypes/debate/components/index.ts`
- Modify: `pages/prototypes/debate.tsx`

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/HowMoneyMovesSection.tsx`:

```tsx
"use client";

import React from "react";
import { ArrowRight, Coins, Scale, Trophy } from "lucide-react";
import type { DebateData } from "./types";

interface HowMoneyMovesSectionProps {
  data: DebateData;
}

function Step({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="flex-1 px-3 text-center">
      <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-neutral-800 text-amber-400">
        {icon}
      </div>
      <h4 className="mt-2 text-sm font-bold text-white">{title}</h4>
      <p className="mt-1 text-xs leading-relaxed text-neutral-500">{body}</p>
    </div>
  );
}

function Chip({
  pct,
  label,
  className,
}: {
  pct: number;
  label: string;
  className: string;
}) {
  return (
    <div className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold ${className}`}>
      <span className="text-sm font-extrabold">{pct}%</span> {label}
    </div>
  );
}

export function HowMoneyMovesSection({ data }: HowMoneyMovesSectionProps) {
  const { payout, beneficiary } = data;
  return (
    <section className="border-t border-neutral-900 px-6 py-10">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-600">How the money moves</div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        No fine print. Here's the split.
      </h2>

      <div className="mt-6 flex items-center justify-between gap-3 rounded-xl border border-neutral-800 bg-neutral-950 p-6">
        <Step
          icon={<Coins className="h-6 w-6" />}
          title="Pot fills up"
          body="Every stake on either side goes into one pot."
        />
        <ArrowRight className="h-5 w-5 flex-shrink-0 text-amber-400" />
        <Step
          icon={<Scale className="h-6 w-6" />}
          title="Host judges"
          body="Once a podcast accepts, their host picks the winner."
        />
        <ArrowRight className="h-5 w-5 flex-shrink-0 text-amber-400" />
        <Step
          icon={<Trophy className="h-6 w-6" />}
          title="Pot pays out"
          body="Winners split the losing side's pot, pro-rata to their stake."
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Chip
          pct={payout.winnersPct}
          label="Winning backers"
          className="border-teal-400/30 bg-teal-400/10 text-teal-300"
        />
        <Chip
          pct={payout.beneficiaryPct}
          label={`Beneficiary (${beneficiary.name})`}
          className="border-amber-400/30 bg-amber-400/10 text-amber-300"
        />
        <Chip
          pct={payout.podcasterPct}
          label="Podcaster (judge)"
          className="border-violet-400/30 bg-violet-400/10 text-violet-300"
        />
        <Chip
          pct={payout.platformPct}
          label="Platform"
          className="border-neutral-700 bg-neutral-900 text-neutral-400"
        />
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Wire into the page**

Uncomment in the barrel. Add `<HowMoneyMovesSection data={debateData} />` to `pages/prototypes/debate.tsx` directly after `<BackASideSection ... />`.

- [ ] **Step 3: Verify visually**

`preview_screenshot` `/prototypes/debate`. Confirm: three-icon flow, four chips on a row (teal/amber/violet/neutral), totals visually to 100%.

---

### Task 12: `MotionInDepthSection` — collapsible opening statements

**Files:**
- Create: `prototypes/debate/components/MotionInDepthSection.tsx`
- Modify: `prototypes/debate/components/index.ts`
- Modify: `pages/prototypes/debate.tsx`

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/MotionInDepthSection.tsx`:

```tsx
"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { DebateData, Side } from "./types";
import { sideGradient } from "./sideTokens";

interface MotionInDepthSectionProps {
  data: DebateData;
}

function StatementCard({
  data,
  side,
}: {
  data: DebateData;
  side: Side;
}) {
  const [open, setOpen] = useState(false);
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  const gradient = sideGradient(side);

  return (
    <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-neutral-900"
      >
        <div className="flex items-center gap-3">
          <div
            className="h-7 w-7 flex-shrink-0 rounded-full"
            style={{ background: gradient }}
          />
          <div>
            <div className="text-xs uppercase tracking-[0.12em] text-neutral-500">Opening statement</div>
            <div className="text-sm font-semibold text-white">{speaker.name}</div>
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 text-neutral-400 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="border-t border-neutral-800 px-5 py-4 text-sm leading-relaxed text-neutral-300">
          {speaker.openingStatement}
        </div>
      )}
    </div>
  );
}

export function MotionInDepthSection({ data }: MotionInDepthSectionProps) {
  return (
    <section className="border-t border-neutral-900 px-6 py-10">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-600">The motion in depth</div>
      <h2 className="mt-2 font-author text-2xl font-bold text-white sm:text-3xl">
        {data.motion}
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-400">
        {data.motionContext}
      </p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <StatementCard data={data} side="A" />
        <StatementCard data={data} side="B" />
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Wire into the page**

Uncomment in the barrel. Add `<MotionInDepthSection data={debateData} />` after `<HowMoneyMovesSection ... />`.

- [ ] **Step 3: Verify visually**

`preview_screenshot`. Click each collapsed card to confirm expand/collapse works.

---

### Task 13: `PodcastsInConsiderationSection` — carousel + +5% badges

**Files:**
- Create: `prototypes/debate/components/PodcastsInConsiderationSection.tsx`
- Modify: `prototypes/debate/components/index.ts`
- Modify: `pages/prototypes/debate.tsx`

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/PodcastsInConsiderationSection.tsx`:

```tsx
"use client";

import React from "react";
import { Megaphone, Plus } from "lucide-react";
import type { DebateData, PodcastInConsideration } from "./types";

interface PodcastsInConsiderationSectionProps {
  data: DebateData;
}

function PodcastCard({
  podcast,
  judgeCutPct,
}: {
  podcast: PodcastInConsideration;
  judgeCutPct: number;
}) {
  return (
    <div className="relative min-w-[220px] flex-shrink-0 rounded-2xl border-2 bg-neutral-900 p-3.5"
      style={{
        borderImage: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9) 1",
      }}
    >
      <div className="absolute right-2 top-2 rounded bg-violet-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.05em] text-violet-300">
        +{judgeCutPct}% if judge
      </div>
      <div className="flex aspect-square w-full items-center justify-center rounded-xl bg-gradient-to-br from-neutral-800 to-neutral-900 text-3xl text-neutral-500">
        {podcast.artEmoji}
      </div>
      <div className="mt-3 text-sm font-bold text-white">{podcast.name}</div>
      <div className="text-xs text-neutral-500">{podcast.listenersText}</div>
      <button
        type="button"
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-400/30 bg-neutral-950 px-3 py-2 text-xs font-semibold text-violet-300 hover:bg-violet-400/10"
      >
        <Megaphone className="h-3.5 w-3.5" />
        Call on {podcast.host.split(" ")[0]}
      </button>
      <div className="mt-1 text-center text-[10px] text-neutral-500">
        {podcast.callingCount.toLocaleString()} calling
      </div>
    </div>
  );
}

export function PodcastsInConsiderationSection({ data }: PodcastsInConsiderationSectionProps) {
  return (
    <section className="border-t border-neutral-900 px-6 py-10">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-600">Podcasts in consideration</div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        Where should this debate happen?
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        The first host to accept becomes the judge — and walks away with {data.payout.podcasterPct}% of the pot. Call on the one you want.
      </p>

      <div className="mt-5 flex gap-4 overflow-x-auto pb-2">
        {data.podcastsInConsideration.map((p) => (
          <PodcastCard key={p.id} podcast={p} judgeCutPct={data.payout.podcasterPct} />
        ))}
        <div className="flex min-w-[220px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-neutral-700 bg-neutral-950 p-6 text-center">
          <div className="flex aspect-square w-20 items-center justify-center rounded-xl border-2 border-dashed border-neutral-700 text-neutral-600">
            <Plus className="h-6 w-6" />
          </div>
          <div className="mt-3 text-sm font-semibold text-neutral-500">Suggest a podcast</div>
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Wire into the page**

Uncomment in the barrel. Add `<PodcastsInConsiderationSection data={debateData} />` after `<MotionInDepthSection ... />`.

- [ ] **Step 3: Verify visually**

`preview_screenshot`. Confirm the carousel scrolls horizontally with `preview_eval` `document.querySelector('.overflow-x-auto').scrollLeft = 400`, then re-screenshot to see the right-side cards. Confirm each card has a `+5% IF JUDGE` badge.

---

**Phase 4 checkpoint:** ask the user whether to commit Phase 4 before moving on.

---

## Phase 5 — Polish (backers wall, mobile, full verification)

### Task 14: `BackersWallSection` — rotating hex avatars by side

**Files:**
- Create: `prototypes/debate/components/BackersWallSection.tsx`
- Modify: `prototypes/debate/components/index.ts`
- Modify: `pages/prototypes/debate.tsx`

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/BackersWallSection.tsx`:

```tsx
"use client";

import React from "react";
import type { DebateData, RecentBacker } from "./types";

interface BackersWallSectionProps {
  data: DebateData;
}

function Hex({ backer }: { backer: RecentBacker }) {
  const fill = backer.side === "A" ? "#fb7185" : "#60a5fa";
  return (
    <div className="flex flex-col items-center">
      <div
        className="flex h-12 w-11 items-center justify-center text-[10px] font-bold text-white"
        style={{
          background: fill,
          clipPath:
            "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)",
        }}
      >
        {backer.initials}
      </div>
      <div className="mt-1 text-[10px] text-neutral-500">{backer.whenLabel}</div>
    </div>
  );
}

export function BackersWallSection({ data }: BackersWallSectionProps) {
  return (
    <section className="border-t border-neutral-900 px-6 py-10">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-600">Backers wall</div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        Who's already in.
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        Tinted by the side they backed. Newest on the left.
      </p>
      <div className="mt-5 flex flex-wrap gap-4">
        {data.recentBackers.map((b) => (
          <Hex key={b.id} backer={b} />
        ))}
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Wire into the page**

Uncomment in the barrel. Add `<BackersWallSection data={debateData} />` after `<PodcastsInConsiderationSection ... />`.

- [ ] **Step 3: Verify visually**

`preview_screenshot`. Confirm red and blue hex avatars are interleaved with timestamps under each.

---

### Task 15: `MobileBottomBar` — two-up sticky bar with locked state

**Files:**
- Create: `prototypes/debate/components/MobileBottomBar.tsx`
- Modify: `prototypes/debate/components/index.ts`
- Modify: `pages/prototypes/debate.tsx`

- [ ] **Step 1: Write the component**

Write `prototypes/debate/components/MobileBottomBar.tsx`:

```tsx
"use client";

import React from "react";
import { Share2 } from "lucide-react";
import type { DebateData, Side } from "./types";
import { sideGradient } from "./sideTokens";

interface MobileBottomBarProps {
  data: DebateData;
  committedSide: Side | null;
  onPickSide: (side: Side) => void;
  onOpenShare: () => void;
}

export function MobileBottomBar({
  data,
  committedSide,
  onPickSide,
  onOpenShare,
}: MobileBottomBarProps) {
  if (committedSide) {
    const speaker = committedSide === "A" ? data.speakerA : data.speakerB;
    const gradient = sideGradient(committedSide);
    return (
      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-neutral-800 bg-neutral-950 px-3 py-3 sm:hidden">
        <button
          type="button"
          onClick={() => onPickSide(committedSide)}
          className="flex-1 rounded-lg px-4 py-3 text-sm font-bold text-white"
          style={{ background: gradient }}
        >
          Locked in for {speaker.name.split(" ")[0]} · + Add more
        </button>
        <button
          type="button"
          onClick={onOpenShare}
          aria-label="Share your side"
          className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg border border-neutral-800 bg-neutral-900 text-white"
        >
          <Share2 className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-2 border-t border-neutral-800 bg-neutral-950 px-3 py-3 sm:hidden">
      <button
        type="button"
        onClick={() => onPickSide("A")}
        className="rounded-lg px-3 py-3 text-sm font-bold text-white"
        style={{ background: sideGradient("A") }}
      >
        Back {data.speakerA.name.split(" ")[0]}
      </button>
      <button
        type="button"
        onClick={() => onPickSide("B")}
        className="rounded-lg px-3 py-3 text-sm font-bold text-white"
        style={{ background: sideGradient("B") }}
      >
        Back {data.speakerB.name.split(" ")[0]}
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Wire into the page**

Uncomment in the barrel. Update `pages/prototypes/debate.tsx` to include the bottom bar. The bar's `onPickSide` should either open the stake panel (if not committed) or scroll to the BackASide section so the user can `+ Add more`. The simplest approach: scroll to `#back-a-side` and let the section handle the UI.

```tsx
// Add to imports
import { MobileBottomBar } from "@/prototypes/debate/components";

// Add an id on the BackASideSection wrapper:
<section id="back-a-side">
  <BackASideSection ... />
</section>

// Add at the end of the return:
<MobileBottomBar
  data={debateData}
  committedSide={committedSide}
  onPickSide={() => {
    const el = document.getElementById("back-a-side");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }}
  onOpenShare={() => setShareSide(committedSide)}
/>
```

(Wrap the existing `<BackASideSection ... />` in a `<section id="back-a-side">` for the scroll target. If you prefer not to add an extra DOM node, pass the id directly into `BackASideSection`'s root.)

- [ ] **Step 3: Verify visually on mobile**

Use `preview_resize` to set viewport to `375x812` (iPhone-class). `preview_screenshot`. Confirm the two-up red/blue bar is fixed to the bottom.

Then `preview_eval`: `window.location.href = '/prototypes/debate?staked=A'` and confirm the bar collapses to one button + share icon.

---

### Task 16: Full-page verification across all four states

**Files:** none (verification only)

- [ ] **Step 1: Untouched state**

Navigate to `/prototypes/debate`. `preview_screenshot` at desktop viewport (1280x900). Confirm sections in this order:
1. Top bar
2. Sticky motion bar
3. Hero (motion is largest type)
4. Live pot
5. Back a side (two CTAs)
6. How money moves (4 chips total 100%)
7. Motion in depth
8. Podcasts in consideration
9. Backers wall

- [ ] **Step 2: Staked A state**

Navigate to `/prototypes/debate?staked=A`. Confirm share modal opens automatically, dismiss, confirm "Locked in for Yann" card replaces the two CTAs.

- [ ] **Step 3: Staked B state**

Navigate to `/prototypes/debate?staked=B`. Confirm share modal opens with blue ring on Dario.

- [ ] **Step 4: Mobile viewport**

`preview_resize` 375x812. `preview_screenshot` over all three URLs (no param, `?staked=A`, `?staked=B`). Confirm:
- Hero portraits stack tightly with VS in the middle (do not break out of the viewport).
- Sticky bar appears at the bottom.
- Share modal renders as a sheet (Dialog primitive handles this).

- [ ] **Step 5: Console log scan**

`preview_console_logs` and `preview_logs`. Expected: no errors. If you see hydration warnings around `useRouter`, double-check the `?staked=` effect uses `router.isReady` if needed:

```tsx
useEffect(() => {
  if (!router.isReady) return;
  // ...
}, [router.isReady, router.query.staked]);
```

- [ ] **Step 6: Type-check and lint**

Run: `npx tsc --noEmit`
Expected: PASS.

Run: `npm run lint -- --max-warnings 0 prototypes/debate` (if the lint script accepts a path; otherwise run the full lint).
Expected: PASS.

Run: `npx jest prototypes/debate/`
Expected: PASS (only the `sideTokens.test.ts` from Task 2).

---

**Phase 5 checkpoint:** ask the user whether to commit Phase 5. Suggested commit message:
```
feat(prototypes): add /prototypes/debate full prototype
```

After commit, summarise to the user:
- URL: `http://localhost:<dev-port>/prototypes/debate`
- Three states demo-able via `?staked=A` / `?staked=B`
- Knobs documented in [the spec](../specs/2026-05-21-debate-page-prototype-design.md#open-knobs)

---

## Self-review notes

- **Spec coverage** — every section in the spec maps to a task: TopBar→Task 4, StickyMotionBar→Task 5, Hero (motion + tale of the tape + beneficiary)→Task 6, LivePot→Task 7, BackASide (with locked state)→Task 9 + BoostStakePanel Task 8, PostStakeShareModal→Task 10, HowMoneyMoves (4-way 70/20/5/5 split)→Task 11, MotionInDepth→Task 12, PodcastsInConsideration (with +5% IF JUDGE badges)→Task 13, BackersWall→Task 14, MobileBottomBar→Task 15. Full-state verification→Task 16.
- **Ring construction** — Task 3 explicitly mirrors the gold-ring DOM shape, satisfying the spec's "speaker rings reuse the gold-ring construction pattern, recoloured" requirement.
- **Payout math** — Task 2 ships unit-tested `estimateReturn` so the share modal and BackASide CTAs both display correct previews.
- **Post-stake share trigger** — Task 10 wires the share modal to auto-open on `?staked=A|B` whether arrived at via the BackASide flow or via a deep link, as required.
- **Commit cadence** — five phase-boundary commit checkpoints, each gated on user approval per repo policy.
- **Out-of-scope items** — live state, resolved state, real Stripe wiring, real share-image generation, and the "rally / matched dollars" mechanic are surfaced as placeholders only (per spec).
