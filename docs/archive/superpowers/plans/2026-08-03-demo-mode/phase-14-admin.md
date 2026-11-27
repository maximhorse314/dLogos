# Phase 14: Admin - out of scope (decision)

Status: Done (decision: SKIP, ledgered). No build.

## Decision

Admin is deliberately NOT brought into demo scope. Rationale (user call, 2026-08-04):

- The `/admin` dashboard is an internal ops tool, not a demo surface for fans or
  investors. The demo's job is the public product, which is fully covered.
- It is `@dlogos.xyz`-gated; the demo user is `@dlogos-demo.test`, so admin is invisible
  today - unlocking it needs a `@dlogos.xyz` demo-admin login as a prerequisite.
- Its core tabs (seeding, AI tools, milestone tweets, emails) depend on the LLM /
  ops-runner / Resend boundaries, which are themselves out of scope - so "full admin"
  isn't reachable regardless of effort.

## What changed

Documentation only: `OUT_OF_DEMO_SCOPE.boundaries.admin` records the decision and the
unlock path; the arch doc notes it. The admin rpcs/tables were already ledgered in
phase 10 (each tagged "admin surface").

## If a demo ever needs admin

1. Make the demo OAuth identity use a `@dlogos.xyz` email so `isDLogosEmail` passes and
   admin unlocks (reuses the phase-9 browser-auth seam).
2. Fixture only the tab(s) that demo needs; leave seeding/AI/email tabs as graceful
   no-ops (their boundaries stay out of scope).
