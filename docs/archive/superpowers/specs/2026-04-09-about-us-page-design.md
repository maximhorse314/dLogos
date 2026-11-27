# About Us Page — Design Spec

**Date:** 2026-04-09
**Route:** `/about-us` → `pages/about-us.tsx`
**Status:** Draft

## Overview

A world-class manifesto-style about page for dLogos. Hybrid approach: wrapped in `LandingLayout` for consistent nav/footer, with bespoke SVG illustrations and section styling adapted from the inspiration code. Colors remapped to the existing design system tokens. A subtle sticky dot-nav provides section navigation.

The existing `pages/about.tsx` remains untouched.

## Page Structure

- **Layout:** `LandingLayout` (no Hero prop — hero is bespoke)
- **Background:** `bg-dld-black`, two ambient fixed radial gradients (purple top-center, gold bottom-right) with parallax scroll offset
- **Navigation:** Sticky dot-nav on the right side (`fixed right-6 top-1/2 -translate-y-1/2`). 8 dots for 8 content sections. Active dot uses gold gradient fill, inactive dots are `bg-dld-violet/30`. IntersectionObserver tracks active section. Click to smooth-scroll.
- **Responsive:** Single column on mobile, grid layouts at `md:` breakpoint. SVG illustrations scale via `w-full max-w-[800px]`.
- **SEO:** `SEOHead` with title "About dLogos — Infrastructure for Dialogue Activism"

## Sections

### 1. Hero
- Centered text: "Infrastructure for **dialogue activism**" (gold gradient on last two words)
- Subtitle paragraph below
- `HeroVisual` illustration: waveform lines converging from chaos (left) to harmony (right), scattered particles, gold convergence point

### 2. Decentralizing the Logos
- Label: "THE NAME"
- Heading: "**d**ecentralizing the **Logos**" (d and Logos in violet)
- Three body paragraphs explaining the name's meaning
- `DecentralizingVisual` illustration: central gold node at top with connection lines fanning out to distributed hexagonal violet nodes below. Labels "CENTRALIZED" and "DISTRIBUTED"

### 3. Why Dialogue
- Label: "WHY DIALOGUE"
- Heading: "Free civilizations were built on it"
- Expandable `TimelineCard` components for 5 eras:
  - Ancient Athens, The printing press, Coffee houses & salons, The long-form podcast era, Now — Dialogue activism
- Each card: gold dot marker, era title in gold gradient, click to expand insight text, chevron indicator
- `TimelineMural` illustration: horizontal 5-era strip (Athens columns, Press, Coffee cup, Podcast rings, Hexagon network) with connecting arrows

### 4. Stewarding Dialogos
- Label: "OUR CRAFT"
- 2-column grid at `md:`: text left, illustration right
- Four body paragraphs on stewarding the art of dialogos
- `StewardingVisual` illustration: two figure silhouettes with flowing lines of meaning between them, central gold glow, pool of light beneath

### 5. Mission / Vision / Values
- Mission + Vision in 2-column grid with left border accents (violet and brightPurple)
  - Mission: "To catalyze valuable conversations."
  - Vision: "The infrastructure layer that transforms zeitgeist energy into timely dialogues and funding for causes."
- Values in 3-column grid of `ValueCard` components with hover-lift:
  - Potlucking (icon), Intellectual Humility (icon), Compassionate Free Speech (icon)
- `ValuesVisual` illustration: three small SVG icons (table with dishes, compass, speech→ear)

### 6. What We Build
- Label: "WHAT WE BUILD"
- Heading: "Dialogue infrastructure, end to end"
- Four `PillarBlock` components (numbered 01-04):
  - 01 Demand aggregation
  - 02 Intelligence layer
  - 03 Activation tools
  - 04 Creator and cause support
- `SystemsVisual` illustration: layered isometric planes (Scattered Signals → Structured Demand → Intelligence → Action) with flow arrows and gold action nodes at top

### 7. Zeitgeist DJs
- Label: "OUR ETHOS"
- 2-column grid at `md:`: illustration left, text right
- Three paragraphs on the DJ metaphor
- `ZeitgeistDJVisual` illustration: robed wizard-DJ figure with gold headphones, two vinyl records (purple Side A, gold Side B), wand casting energy particles, floating conversation bubbles

### 8. Closing CTA
- Centered heading: "Great civilizations were built on dialogue. **We're restoring that infrastructure** for the age of AI." (gold gradient on emphasized text)
- Subtitle paragraph
- `ClosingVisual` illustration: converging lines meeting at a dawn-light point on the horizon
- Two CTA buttons:
  - Primary (violet gradient): "Shape a conversation →" linking to `/`
  - Secondary (violet border outline): "Follow @dlogosxyz" linking to `https://twitter.com/dlogosxyz`

### 9. Team (new)
- Centered label: "THE TEAM"
- 2-column grid of cards using `GlassCard` from V3 primitives
- Each card: `GoldRingAvatar` with fallback initials (size `lg`), name, role, one-liner bio
- Founders:
  - Ankit — Co-founder & CEO — Leads product, engineering, design, operations, and fundraising
  - Brian Lowenstein — Co-founder & COO — Leads go-to-market, podcaster relationships, partnerships, and brand

### Dividers
Between each section: 1px line with `linear-gradient(90deg, transparent, dld-violet/20, transparent)` inside max-width container.

### Footer
- Single line: "dLogos · dlogos.xyz · Shape the dialogues that shape the future" in Space Mono, centered, muted
- (LandingLayout footer renders below this)

## Animations

All animations use a shared `useInView` hook:
- IntersectionObserver with `threshold: 0.12`, fire-once (unobserve after first intersection)
- Fade-up: `opacity 0→1`, `translateY(28px→0)`, `transition: 0.7s ease` with staggered `delay` prop
- SVG elements: individual opacity/radius transitions with cascading delays for a "drawing in" effect
- Timeline cards: `max-height` + `opacity` transition on expand/collapse
- Value cards: `translateY(-6px)` on hover with box-shadow
- No framer-motion dependency — pure CSS transitions + IntersectionObserver

## Color Mapping

| Inspiration Token | Design System Token | Tailwind Class |
|---|---|---|
| `C.violet` (#826BFF) | `--dld-violet` | `text-dld-violet`, `bg-dld-violet` |
| `C.goldStart` (#947845) | `--dld-gold-1` | `from-dld-gold1` |
| `C.goldMid` (#FFCC5F) | `--dld-gold-2` | `via-dld-gold2` |
| `C.goldEnd` (#E0C895) | `--dld-gold-3` | `to-dld-gold3` |
| `C.black` (#000000) | `--dld-black` | `bg-dld-black` |
| `C.darkGrey` (#1A1A1A) | `--dld-dark-grey` | `bg-dld-darkGrey` |
| `C.white` (#FFFFFF) | `--dld-white` | `text-dld-white` |
| `C.deepPurple` (#1E1252) | No token — hardcoded in SVGs | Inline hex |
| `C.royalPurple` (#311C83) | No token — hardcoded in SVGs | Inline hex |
| `C.brightPurple` (#6450C3) | ~`--dld-violet-mid` | `text-dld-violetMid` |

## Typography

| Usage | Font | Tailwind |
|---|---|---|
| Headings (h1, h2) | Author / DM Sans | `font-author` |
| Body text | DM Sans | `font-dm-sans` |
| Labels (section markers) | Space Mono | Inline `fontFamily` (no Tailwind token) |
| Gold gradient text | — | `bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent` |

## Component Architecture

```
pages/about-us.tsx                  — Page, LandingLayout, section composition, dot-nav state
components/about/
  illustrations/
    HeroVisual.tsx                  — Waveform chaos→harmony SVG
    DecentralizingVisual.tsx        — Network constellation SVG
    TimelineMural.tsx               — Horizontal eras strip SVG
    StewardingVisual.tsx            — Two figures in dialogue SVG
    ValuesVisual.tsx                — Three value icon SVGs
    SystemsVisual.tsx               — Layered systems diagram SVG
    ZeitgeistDJVisual.tsx           — Robed DJ wizard SVG
    ClosingVisual.tsx               — Convergence horizon SVG
  sections/
    AboutHero.tsx                   — Hero section
    DecentralizingSection.tsx       — Name explanation
    WhyDialogueSection.tsx          — Timeline + mural
    StewardingSection.tsx           — Dialogos craft
    MissionVisionValues.tsx         — Mission, vision, values grid
    WhatWeBuildSection.tsx          — Four pillars
    ZeitgeistDJSection.tsx          — DJ ethos
    ClosingSection.tsx              — CTA + closing visual
    TeamSection.tsx                 — Founder cards
  primitives/
    Fade.tsx                        — useInView + fade-up wrapper
    GoldText.tsx                    — Gold gradient text span
    SectionDivider.tsx              — Purple gradient 1px line
    DotNav.tsx                      — Sticky dot section navigator
    TimelineCard.tsx                — Expandable era card
    ValueCard.tsx                   — Hover-lift value card
    PillarBlock.tsx                 — Numbered feature block
```

## Reused Components

- `LandingLayout` from `components/ui/layouts/`
- `GoldRingAvatar` from `components/v3/`
- `GlassCard` from `components/v3/`
- `SEOHead` from `components/`

## No New Dependencies

All animations are CSS transitions + IntersectionObserver. No framer-motion, no new packages.

## CTA Links

- Primary button: `/` (home)
- Secondary button: `https://twitter.com/dlogosxyz`
