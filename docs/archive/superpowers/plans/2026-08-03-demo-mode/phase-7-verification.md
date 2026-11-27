# Phase 7: Agent full-flow verification + runbook

Status: Done. mocks/demo/verify/full-flow.mjs landed and passes 10/10 on a freshly-booted DEMO_STRICT server (VERDICT: PASS, exit 0): reset baseline 12 -> rich page renders -> sign 12->13 via the engage flow -> dedup return visit -> topic vote 201 -> share 9->10 -> boost $125->$150 -> campaign 8->9 -> sparse holds -> reset restores every surface (signatures, boosts, campaign). Script encodes every phase 4-6 driver lesson as inline comments (type-property selection, native setters, container-scoped submits, geometry scoping) and fails on any unmocked/un-fixtured leak or api 5xx seen by the browser. Screenshots to mocks/demo/verify/shots/ (gitignored). Runbook merged into docs/features/demo-mode/architecture.md (start, tour URLs, reset, strict, verify, known gotchas + benign noise). Deviations from plan: verified on this machine only (no second clean machine available - the runbook self-validation stands on .env.demo.example + zero real creds needed); CI wiring deliberately not done per plan (team decision pending). Operational note: pipe the script through tail/head and you see NOTHING until exit - run it with direct output.
Depends on: Phases 3-6.

## Goal

Prove the original ask: an agent drives the entire journey in a real browser against `DEMO_MODE=1` with zero real backend, eyeballing every step. Ship the runbook so any teammate (or their Claude) can do the same in two minutes.

## The scripted pass

Use headless Playwright (already a devDependency, used by capture scripts) or HelpingHand agent mode; Playwright preferred for repeatability in CI later. Script lives at `mocks/demo/verify/full-flow.mjs` (node script, same style as `scripts/capture-multipage.mjs`).

Steps the script performs, screenshotting each:
1. `POST /api/dev/reset` (known baseline)
2. Load rich nomination page: assert hero name, signature count == fixture baseline, topics visible
3. Sign (name + email): assert success UI, count == baseline + 1, supporter wall grew
4. Vote a topic: assert count bump
5. Share (copy link path): assert share counter moved
6. Boost $25 hosted flow: assert return state + boost banner
7. Load campaign page, sign it, assert count
8. Sparse podcast page: assert graceful empty states
9. `POST /api/dev/reset`, reload page 2: assert counts back to baseline
10. Exit non-zero on any assertion failure or any page console error containing `unmocked` (run the server with `DEMO_STRICT=1` for this)

Also do one HUMAN eyeball pass (or HelpingHand agent visual pass) for the things assertions miss: layout, images, obviously-fake-looking data. Fixture content should read like a plausible product, not like "Test Podcast 1".

## Runbook (goes into docs/features/demo-mode/architecture.md, not a new file)

Must cover, briefly:
- start: copy `.env.demo.example` values into `.env.local`, `$env:DEMO_MODE="1"; npm run dev`
- reset: `POST /api/dev/reset`
- strict mode: `DEMO_STRICT=1` semantics (warns become throws; agents/CI use it)
- extend: pointer to the CLAUDE.md checklist (Phase 8)
- verify: `node mocks/demo/verify/full-flow.mjs`
- known not-covered surfaces: link to OUT_OF_DEMO_SCOPE.ts as the living list

## Verification gate

- full-flow script passes clean on a cold `DEMO_STRICT=1` server, screenshots attached to the PR.
- A second machine test (or clean clone): fresh `npm install`, follow only the runbook, demo works. This validates the runbook, not the code.
- `npm test` green.

## Notes

- If the script is flaky, fix determinism at the source (fixture data, polling intervals) rather than adding sleeps; the nomination page has 60s pollers which are irrelevant at script timescales.
- Do NOT wire the full-flow script into CI in this phase; that is a Phase 8 decision with the team (it needs a dev-server boot in CI, real cost).
