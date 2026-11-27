# Frontend performance profiler

Automatic, repeatable performance profiler for the dLogos Next.js app. Drives headless
Chromium over the Chrome DevTools Protocol (Playwright + CDP) and captures **real trace
data** — no guessing. Built to run the same way locally and in CI, and to flag
regressions against a committed baseline.

It's a separate npm project (own `package.json`) on purpose, so Playwright never lands in
the Next/Vercel bundle — same pattern as `worker/` and `ops-runner/`.

## What it measures

Per scenario, over a measured interaction window (CPU throttled 4x to mimic a mid phone):

- **Jank** — p95 `BeginMainFrame` time and % of frames over the 16.7ms (60fps) budget.
  These are window-independent, so they're valid to compare across runs.
- **Long tasks** — count + total ms of main-thread tasks over 50ms (the freezes you feel).
- **Web vitals** — LCP, FCP, CLS.
- **Layout/style thrash** — style-recalc and layout counts + durations (from
  `Performance.getMetrics` deltas, exact, not guessed from the trace).
- **Memory** — JS heap growth over the window (MB and MB/min) with periodic samples; the
  idle scenario is the leak detector.
- **DOM / listeners** — node and event-listener growth (leak signals) + DOM-mutation count
  (a re-render proxy).
- **Main-thread cost breakdown** — scripting / style+layout / paint+raster / parsing, plus
  the top individual trace events by cost.
- **Network** — request count, total payload KB, biggest payloads, and repeated fetch/XHR
  endpoints in the window (possible N+1).

## Scenarios

| name | what it does |
|---|---|
| `home-to-nomination` | The reported pain: load home, click the "View nomination" CTA, wait for the nomination page to become interactive. |
| `nomination-cold-load` | Full document load of the nomination page from blank (SSR parse + hydration + mount fetches). |
| `nomination-idle` | Nomination page sitting idle — surfaces `requestAnimationFrame` burn, polling, and heap leaks. |
| `nomination-scroll` | Scroll top-to-bottom — surfaces scroll-handler jank and layout thrash. |

## Run it

One-time: `npm install && npx playwright install chromium` (in this directory).

Against a local demo build (deterministic, zero backend — recommended):

```bash
# first time, build the app in DEMO_MODE (bakes the build-time flag):
node profile.mjs --target demo --build

# subsequent runs reuse the .next build:
node profile.mjs --target demo
```

Against any live server (real data, e.g. prod/preview):

```bash
node profile.mjs --url https://dlogos.xyz
```

The `home-to-nomination` scenario works as-is against any server (it clicks whatever nomination
CTA the home page renders). The direct nomination scenarios (`nomination-cold-load`, `-idle`,
`-scroll`) use a demo fixture URL, so point them at a real page with `NOM_URL`:

```bash
# On Git-Bash for Windows, prefix MSYS_NO_PATHCONV=1 or the leading slash gets mangled to a drive path.
MSYS_NO_PATHCONV=1 NOM_URL="/podcasts/<slug>/guests/<handle>" node profile.mjs --url https://dlogos.xyz
```

Useful flags: `--only <scenario>`, `--idle <ms>` (default 90000), `--cpu <rate>` (default 4),
`--dev` (use `next dev` instead of a prod build — faster boot, NOT representative perf),
`--port <n>` (default 3009).

Output lands in `runs/<timestamp>/` — `report.md` (readable) and `result.json` (raw).

## Regression gating (CI)

The committed baseline lives in `baselines/demo.json`. A run compares against it and prints
any metric that got meaningfully worse (worse by both a relative % and an absolute amount, so
noise doesn't trip it).

```bash
node profile.mjs --target demo --strict          # exit 1 if regressed
node profile.mjs --target demo --update-baseline # record a new baseline (after a known-good change)
```

`DEMO_MODE` uses in-memory fixtures, so numbers are stable run to run — that's what makes it a
usable gate. Note it uses fixture data, so it faithfully reflects client-side render/JS/jank/
memory but not real production payload sizes or backend N+1 — for those, profile `--url`
against prod/preview.
