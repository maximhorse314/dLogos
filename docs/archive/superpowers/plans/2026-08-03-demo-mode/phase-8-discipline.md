# Phase 8: The discipline (make it team property)

Status: Done (except the two items that must wait for humans). Landed: CLAUDE.md "Demo Mode (DEMO_MODE)" MUST FOLLOW section with the 5-step checklist; arch doc Status Active with a Feedback & improvements section; "Demo mode" tech-debt block (7 unconverted Stripe routes, 6 remaining createClient bypasses, plausible-math drift, scanner blind spot, stubbed boundaries, CI decision). Enforcement dry-run PASSED: a scratch lib file calling .rpc("get_totally_new_thing") failed coverage.test.ts naming the calling file and printing the fix instructions; removing it went green - the discipline bites. Waits for humans: (1) the #build handoff message is drafted for Varand to review and send himself (agents do not post to team channels); (2) this plan dir gets deleted when the PR stack merges, not before - reviewers need it, and the SOP keys deletion to completion.
Depends on: Phase 7 verified. This phase is docs + enforcement, near-zero code.

## Goal

Any teammate's Claude extends, maintains, and relies on demo mode the same way they already handle seeding sections or analytics events: a checklist in CLAUDE.md, a build-enforced test, a durable arch doc, and honest tech-debt entries. After this phase, demo coverage grows as a side effect of normal feature work, not as a project.

## Work items

1. CLAUDE.md section (the repo one, next to the other MUST FOLLOW blocks), titled "Demo mode (DEMO_MODE)". Content, kept tight, mirroring the "Adding a new seeding section" style:

   > When you build or change a feature that touches data, keep demo mode working:
   > 1. New table read/write: add or extend `mocks/demo/fixtures/<table>.json` (+ `relations.ts` if it has FKs used in embedded selects). Direct table ops need no other work, the generic builder covers them.
   > 2. New `.rpc("X")` call: add a handler file under `mocks/demo/supabase/rpcs/` and register it, OR register X in `OUT_OF_DEMO_SCOPE.ts` with a reason. The coverage test fails the build until you do one of the two, you cannot skip this.
   > 3. New external boundary (payment, search, media, AI): add a flag-gated fake under `mocks/demo/boundaries/` or a fail-closed guard at its service chokepoint. Never let demo mode silently reach a real host.
   > 4. Before PR: `DEMO_STRICT=1 npm run dev`, walk your feature, no unmocked throws; `npm test` green.
   > 5. Handler math is plausible-not-exact by design; if drift starts to matter for a demo, log it in `docs/tech-debt.md` rather than perfecting SQL parity.

2. Finalize `docs/features/demo-mode/architecture.md`: Status Planned -> Live, absorb the runbook (Phase 7), the boundary table, the two guarantees, the Mermaid diagram, and a short "Feedback & improvements" section cross-referenced with tech-debt. Confirm it is registered in `docs/README.md` (done in Phase 1, verify it survived).

3. `docs/tech-debt.md` entries for the known deliberate gaps:
   - handler-vs-SQL drift risk and the optional staging-snapshot fixture importer idea
   - coverage scan blind spot: dynamic rpc names (none known today)
   - boundaries stubbed but not faked (ES/explore, Mux video, LLM seeding, auth deep-login)
   - any module-level `new Stripe` call sites not converted in Phase 6

4. Team handoff: short #build message + demo of the full-flow script output (per team workflow; written like a human, no AI tells). Decide with Ankit/Arnob whether the full-flow script joins CI (cost: dev-server boot per run) or stays a pre-release manual gate.

5. Housekeeping per SOP: delete `docs/superpowers/plans/2026-08-03-demo-mode/` (this dir) once everything above is merged; the arch doc is the durable record. Update ClaudeState (tasks removed, arch/gotcha entries added: the globalThis store trap, the DEMO_STRICT convention, the coverage-test contract).

## Verification gate

- A dry run of the discipline itself: take one small real feature branch (or simulate one) that adds a new `.rpc()` call, confirm the coverage test fails with the instructive message, follow the checklist, confirm it passes. The discipline is only real if the enforcement actually bites.
- CLAUDE.md + arch doc + tech-debt merged to develop.
- Plan dir deleted.
