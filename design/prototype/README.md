# dLogos Prototype — source of truth

Design artifact for the **reimagined dLogos app**, built as ~24 interactive screens in the Claude Design project **"dLogos Prototype"** (claude.ai/design), backed by the design-system project **"dLogos DS"**. Not app code; nothing here ships. Spec: [`docs/archive/superpowers/specs/2026-07-15-claude-design-prototype-design.md`](../../docs/archive/superpowers/specs/2026-07-15-claude-design-prototype-design.md).

**Style:** editorial terracotta / organic (single warm theme, no light/dark), from the approved "dLogos Homepage Reimagined" export in `reference/`.

## Layout

```
reference/   approved Claude Design exports — the style source (homepage export lives here)
tokens/      fonts.css (base64 Author/DM Sans/Playfair, extracted from the export)
             tokens.css (palette/type/radii/shadows/grain — single warm theme)
             components.css (buttons, cards, avatars, meters, liveliness, nav, modules)
system/      _src/*.html card sources (first line: <!-- @dsCard group="…" … -->)
             *.html built self-contained DS cards → synced to "dLogos DS"
data/        corpus.json — the shared mock-data fiction every screen inlines
screens/     _src/*.html screen sources → *.html built self-contained screens
build.py     wraps each _src fragment with the inlined CSS (+ window.CORPUS for screens)
```

Build: `python3 build.py` (from this directory). Preview: launch config `prototype`
serves this directory at `http://localhost:3106` (python http.server).

## Rules

1. **Canonical direction:** this repo is canonical for the *system* (tokens, components, corpus). Claude Design is canonical for each *screen* after handoff — screens may drift deliberately; winners get re-exported to `reference/`.
2. **Screens are single-file HTML** — no external requests, no external images (avatars = initials + organic gradient), vanilla JS interactivity only.
3. **Capital signal everywhere:** every entity card shows pledge/boost context (spec rule #13).
4. **Corpus provenance:** real content (podcasts, campaigns, vote counts, causes) pulled 2026-07-15 from dlogos.xyz public read API; fan identities, amounts, topics, episodes, polls, orgs, signals are fabricated (`seeded: false` where entity-level). Never add real user emails/private data; never put words in a real person's mouth.

## Screen inventory & status

**Claude Design project:** [dLogos Prototype](https://claude.ai/design/p/993985c1-ce5c-4bdc-8d21-6c72bbbd6ab6) — screens get dropped into the project chat and imported verbatim by the design agent.

Inventory revised 2026-07-15 per Ankit's sheet + answers: Guests Inner = **speaker profile** (campaign room is its own design); Polls = example-driven engagement surface (cause polls + next-guest polls); Next Guests folded into Explore/Podcast queues + Polls; omni-channel = **ambient rule** (src-mix bars, signal sections, chiron), not a screen; Host Studio owns Manage/Dashboard/Widget.

| ID | Screen | Wave | Status |
|----|--------|------|--------|
| A1 | Explore | 1 | ✅ in Claude Design |
| A2 | Home Dashboard | 1 | ✅ in Claude Design |
| A3 | Podcast Outer (directory) | 3 | ✅ in Claude Design |
| A4 | Podcast Inner (show room) | 1 | ✅ in Claude Design |
| A5 | Guests Outer (speaker directory) | 3 | ✅ in Claude Design |
| A6 | Guests Inner (speaker profile) | 3 | ✅ in Claude Design |
| A6b | Campaign Room (guest × show) | 1 | ✅ in Claude Design |
| A7 | Topics Outer | 3 | ✅ in Claude Design |
| A8 | Topics Inner | 3 | ✅ in Claude Design |
| A9 | Episodes Outer | 3 | ✅ in Claude Design |
| A10 | Episodes Inner | 3 | ✅ in Claude Design |
| B1 | Onboarding (shows→guests→causes→topics) | 2 | ✅ in Claude Design |
| B2 | Vote → Share/Pledge flow | 1 | ✅ in Claude Design |
| B3 | Start a Campaign | 2 | ✅ in Claude Design |
| B4 | Podcast Shaper | 2 | ✅ in Claude Design |
| C1 | Pledge surface | 2 | ✅ in Claude Design |
| C2 | Polls (cause + next-guest example polls) | 2 | ✅ in Claude Design |
| C3 | Causes | 2 | ✅ in Claude Design |
| C5 | Orgs Outer | 3 | ✅ in Claude Design |
| C6 | Orgs Inner | 3 | ✅ in Claude Design |
| D1 | Host Studio | 4 | ✅ in Claude Design |
| D2 | Manage Page (host) | 4 | ✅ in Claude Design |
| D3 | Dashboard (host analytics) | 4 | ✅ in Claude Design |
| D4 | Widget (embed viewport) | 4 | ✅ in Claude Design |
| E1 | Notifications | 4 | ✅ in Claude Design |
| E2 | Settings | 4 | ✅ in Claude Design |

Wave 0 (kit) = built ✓, verified ✓ — "dLogos DS" design-system project still needs an interactive `/design-login` (or manual import of `system/*.html`).

## Workflow

1. Build/edit kit + screens here (Claude Code) → verify in a browser.
2. Sync `system/` to **dLogos DS** via the DesignSync tool (incremental, per-file).
3. Import each screen into **dLogos Prototype** in the Claude Design app (manual — Ankit); iterate there per screen.
4. Add each shipped screen to the Notion **Prototype Tracker** with its Claude Design link.
