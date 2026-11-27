# Agentic UI/UX Auto-Sweep

Status: **Planned** (design; no code yet)

Automated UI/UX review across the app: an agent captures every screen and flags
layout/contrast/copy/broken-state/a11y issues, run on demand and (later) in CI. This doc
is the design to align on before building.

## Design pillars

1. **Demo mode is the substrate.** The sweep runs against `DEMO_MODE` (see
   [demo-mode.md](../demo-mode/architecture.md)) - a deterministic, backendless, resettable app. Fixed
   fixtures mean the same screens every run, which is the thing that makes both visual
   regression and agent review stable instead of flaky. No demo mode = no reliable sweep.
2. **Two layers, and never confuse them.** Hard-gating a merge on an LLM's subjective
   opinion makes CI flaky and teaches devs to ignore it. So:
   - **Deterministic gate (may block merge):** objective, reproducible, no LLM.
   - **Agentic advisory (never blocks):** the vision agent's findings are a report humans
     triage. A finding *category* graduates to the gate only once it's proven low-noise.
3. **Cost-aware cadence.** The vision pass is expensive; don't run it on every PR.
4. **Reuse, don't rebuild.** `mocks/demo/verify/full-flow.mjs` (Playwright + demo) and the
   phase-9 crawler are ~80% of the capture harness.

## The two layers

### Deterministic gate (objective signals)
| Signal | How | Notes |
|---|---|---|
| Console errors / uncaught exceptions | Playwright `console`/`pageerror` | needs a benign-noise allowlist (PostHog dummy-token, favicon 404, null-image proxy 400) |
| Same-origin 4xx/5xx | Playwright `response` | demo makes these meaningful (no real-backend noise) |
| Accessibility (WCAG) | `@axe-core/playwright` per page | industry standard, objective |
| Layout overflow / off-screen CTAs | DOM: `scrollWidth > clientWidth`; element rects vs viewport | catches broken responsive layouts |
| Blank / near-blank render | text length + element count threshold | catches render failures a 200 hides |
| Visual regression | committed baseline screenshots, pixel diff | **only viable because demo fixtures are deterministic** |

### Agentic advisory (subjective quality)
A Claude vision pass reviews each screenshot against the design system + heuristics
(spacing, hierarchy, contrast beyond WCAG, copy, cross-page consistency, "looks broken /
AI-slop / off"). Returns structured findings and posts an annotated report. Catches what
rules can't; stays advisory.

```
{ route, viewport, state, severity: critical|major|minor|nit,
  category: layout|spacing|contrast|copy|a11y|broken-state|consistency,
  location, description, suggestedFix }
```

## Pipeline

```mermaid
flowchart LR
  A[boot DEMO_MODE app<br/>local process OR Vercel preview] --> B[/api/dev/reset]
  B --> C[capture matrix<br/>routes x viewports x states<br/>screenshot + aria + console + network + axe]
  C --> D[deterministic checks]
  C --> E[agent vision pass<br/>Claude]
  D --> F[gate: pass/fail]
  E --> G[advisory report<br/>PR comment + findings.json + shots]
```

**Capture matrix:** curated key routes (home, explore, podcast, nomination, campaign,
episode, blog, search, profile) x viewports (desktop 1440, mobile 390) x states (anon,
logged-in). Start curated, not a full crawl - a stable ~15-screen list beats a flaky crawl.

**Capture target:** local `npm run dev` (full interactivity) OR a hosted Vercel **preview
URL** running demo mode (no local boot; read-only writes per the serverless caveat in
demo-mode.md). For a visual sweep the preview URL is ideal.

## Cadence (don't run vision every PR)

- **Every PR:** deterministic checks on **changed surfaces only** (git diff -> affected
  routes). Fast, cheap, gates.
- **Nightly / on `ui-sweep` label / pre-release:** full agentic vision sweep across all
  screens. Expensive, advisory. (Same reasoning as keeping `full-flow.mjs` out of per-PR
  CI - the dev-server boot + vision cost.)

## Rollout

1. **Harness (run now, no CI):** `mocks/demo/verify/ui-sweep.mjs` - boot demo, capture the
   matrix, run axe + console/overflow, emit `ui-sweep-report.md` + `shots/`. Agents/humans
   run it today. This is the reusable core the CI job later calls. *(This is the "agents do
   a UI/UX sweep" ask, delivered.)*
2. **+ Agent pass:** add the Claude vision review -> findings in the report (advisory).
3. **+ CI wiring:** GitHub Action - deterministic gate on changed surfaces per PR, full
   vision sweep nightly/on-label, results as PR comment + artifacts. Needs an
   `ANTHROPIC_API_KEY` secret and a cost budget (team decision).
4. **+ Harden:** commit visual-regression baselines; graduate proven agent categories into
   the gate.

## Trade-offs & risks

- **Agent non-determinism** - mitigated by keeping it advisory; gate only on deterministic
  signals.
- **Vision cost** - mitigated by changed-surface targeting + nightly cadence, not per-PR.
- **Screenshot flakiness** - fonts/animations/timing. Mitigate: disable animations, wait
  for network-idle + a settle delay, mask known-dynamic regions. Demo fixtures remove the
  biggest source (data).
- **Coverage is only as good as the fixtures** - surfaces not seeded in demo mode (admin,
  etc., see `OUT_OF_DEMO_SCOPE`) can't be swept until fixtured.

## Feedback & improvements

- (accumulates once built; cross-reference `docs/tech-debt.md`)
