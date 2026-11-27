# dLogos Prototype — Claude Design reimagine (design spec)

**Date:** 2026-07-15 · **Status:** Approved (Ankit) · **Owner:** ankit

**Deliverable:** an interactive, per-screen-editable prototype of the reimagined dLogos app in Claude Design (claude.ai/design). This is a design artifact, not app code — nothing here ships to production.

## Goal

Reimagine the full dLogos experience as ~24 interactive screens in one Claude Design project so product direction can be iterated visually and fast, decoupled from the production codebase. Visual direction: the editorial **terracotta / organic** style of the approved "dLogos Homepage Reimagined" export — a single warm theme, deliberately **no light/dark mode**.

## Locked decisions (Ankit, 2026-07-15)

1. **One Claude Design project — "dLogos Prototype"** — holds all designs. One design per experience gives independent editability.
2. A separate **design-system project — "dLogos DS"** — synced from this repo via the DesignSync tool (component cards are HTML files with first-line `<!-- @dsCard group="…" -->` markers, shown in the app's Design System pane). This is what keeps ~24 independently-edited screens looking like one product.
3. **Mock data comes from real content**: pulled from prod's public read API (podcasts, guests/nominations, vote counts, campaigns, pledge causes). **Fan identities and pledge amounts are fabricated** (privacy); **orgs / polls / omni-channel signals are fictional** where the concept doesn't exist in prod yet. No staging/prod DB access — public HTTP GETs only.
4. **Host suite** (list items #23–26): Host Studio = host portal home · Manage Page = the host's page-management surface · Dashboard = host analytics · Widget = embeddable vote/pledge unit.
5. Source of truth lives **in-repo at `design/prototype/`** (inert for CI and the Next build).
6. Linear is not a requirements source for this effort (Notion Prototype Tracker + the real codebase are).

## Architecture — three layers

1. **The kit** (`tokens/` + `system/`, repo-canonical): terracotta palette, editorial type pair, spacing/radii, organic shape & texture treatments extracted from the reference export, plus the ~15 recurring components — campaign card, pledge meter + boost CTA, vote button states, liveliness ticker, poll module, topic/episode/guest/org cards, stepper, nav shell, notification row, widget frame. Synced to "dLogos DS". List item #13 ("featuring pledges throughout") is a **system rule** here — every entity card carries a capital signal — not a screen.
2. **The screens** (`screens/`, one self-contained HTML per experience): flows are single designs with internal steps (Onboarding = one 4-step stepper design). Interactivity is inline vanilla JS — vote toggles, animating meters, tab switches, simulated-live pulses.
3. **The shared fiction** (`data/corpus.json`): one corpus — same podcasts, guests, campaigns, fans, pledges everywhere — inlined into every screen so the whole prototype tells one coherent story (the campaign on Explore is the one in the Widget, Notifications, and Host Studio).

**Canonical-direction rule (prevents sync hell):** the repo is canonical for the *system* (tokens, components, corpus); Claude Design is canonical for each *screen* once handed over for iteration. Winning screens get re-exported into `reference/` as the record for the eventual real rebuild. No bidirectional syncing.

## Repo layout

```
design/prototype/
  reference/     approved Claude Design exports (style source; homepage first)
  tokens/        tokens.css — palette/type/spacing/radii/texture (extracted from reference)
  system/        @dsCard component previews → synced to "dLogos DS"
  data/          corpus.json — the shared fiction (raw API pulls stay in session scratchpad)
  screens/       one self-contained .html per experience
  build.mjs      (from Wave 1) inlines tokens + corpus into screens
  README.md      inventory, status, conventions, sync steps
```

## Screen inventory (24 designs, 5 groups)

| # | Design | Notes |
|---|--------|-------|
| A1 | Explore | liveliness factor, live campaigns from Orchestrator (corpus snapshot), categories |
| A2 | Home Dashboard | logged-in fan home |
| A3–A4 | Podcast Outer / Inner | directory + detail |
| A5–A6 | Guests Outer / Inner | directory + nomination detail |
| A7–A8 | Topics Outer / Inner | directory + topic detail |
| A9–A10 | Episodes Outer / Inner | directory + episode detail (AI breakdown, moments) |
| B1 | Onboarding | one design, 4 steps: shows → guests → causes → topics |
| B2 | Vote → Share / Pledge | post-vote momentum flow |
| B3 | Start a Campaign | multi-step flow |
| B4 | Podcast Shaper | fan tool for shaping topics/questions |
| C1 | Pledge surface | pledge/boost detail experience |
| C2 | Polls | poll surface (also a kit module) |
| C3 | Causes | seeded from prod `pledge-causes` where possible |
| C4 | Next Guests | "who's next" surface |
| C5–C6 | Orgs Outer / Inner | organizations (fictional content) |
| D1 | Host Studio | host portal home |
| D2 | Manage Page | host page management |
| D3 | Dashboard | host analytics |
| D4 | Widget | embed-sized viewport |
| D5 | Omni-channel Data | X / Reddit / YouTube signals around campaigns |
| E1 | Notifications | |
| E2 | Settings | |

## Conventions

- Screens are **single-file HTML** — no external requests, fonts/images inlined or system-stack, Claude Design-compatible (mirrors how the app exports).
- Every screen embeds the same tokens + corpus (inlined by `build.mjs`) and a slim prototype nav/switcher.
- Capital signal on every entity card (rule #13). Liveliness is simulated from corpus data — tickers, sparklines, "n votes in the last hour" pulses. No network calls.
- Fabricated fan names only; never real user emails or private data in the corpus.

## Waves

0. Kit: tokens from the reference export → `system/` cards → "dLogos DS" synced. **Blocked on the reference file being copied into `reference/`.**
1. Core loop (proves the system): Explore, Podcast Inner, Guest Inner, Vote→Pledge, Home Dashboard.
2. Flows + capital: Onboarding, Start a Campaign, Shaper, Pledge, Polls, Causes, Next Guests.
3. Outers + orgs: the four Outers, Topics/Episodes Inner, Orgs.
4. Host suite + chrome: Host Studio, Manage, Dashboard, Omni-channel, Widget, Notifications, Settings.

Each wave is browser-verified before the next starts; each screen then gets imported to "dLogos Prototype" (manual, Ankit — DesignSync only covers the DS project) and a row in the Notion Prototype Tracker with its link.

## Out of scope

Production code, backend/API changes, auth, light/dark theming, pixel-parity with the current app, syncing screen edits back automatically.

## Risks / notes

- Screen drift after handoff is deliberate (canonical-direction rule); the kit is the consistency anchor.
- Claude Design's import path for full screens is owned by Ankit in the app; if it changes, only the handoff step changes.
- Process deviation, on purpose: no separate implementation-plan doc — the wave plan above + claudestate task t16 are the plan (kept lean per CLAUDE.md).
