# Resend Phase 1.5 — E2E Proof + Provisioning Design

**Date:** 2026-06-25
**Status:** Approved design, pre-implementation
**Branch:** `feature/resend-phase-1.5` (off `develop`; Phase 1 merged in #1888)

## Goal

Prove the whole Resend path works end-to-end on testnet — **vote → contact upserted →
added to segments → automation fires → email sends** — using a deliberately distinct test
email so it's unmistakably "from Resend," then retire the legacy vote email. Phase 1.5 is
mostly operational (Resend dashboard + testnet steps a human runs); the only code is a
reusable provisioning script now and the email-disable migration after E2E passes.

Companion docs: architecture `docs/archive/resend/architecture.md` (phasing); Phase 1
spec `docs/superpowers/specs/2026-06-24-resend-contact-sync-phase1-design.md`.

## Decisions (locked)

| Decision | Choice |
|---|---|
| Provisioning script scope | **Full registry, reusable** — all 14 properties + all 8 global segments + the `campaign.voted` event definition, create-if-missing. Becomes the seed of the Phase-2 `sync-registry` deploy step. |
| Global-segment recording | The script **reuses `ensureSegment` from `services/resend/segments`** so each global segment is created in Resend **and recorded in `resend_segments`** — no duplicate-segment drift when the runtime helper later looks them up. |
| Email-disable packaging | **Separate PR (B), only after E2E is green.** PR A (this plan) = provisioning script + setup/E2E checklist doc. The migration that drops the email `net.http_post` is its own follow-up PR, gated on E2E success — never an email gap. |
| Test automation + template | **Checklist only.** The automation + a distinct test email template are built by the human in the Resend dashboard; this PR ships a precise checklist, no template code in the repo. |
| Env / target | Script is env-driven (`RESEND_API_KEY` + `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`); run against **testnet** first for the E2E, prod later. E2E runs on testnet with `DEBUG_RESEND_SYNC=true`. |

## Components

### 1. `scripts/resend/provision-resend.ts` (code — PR A)
One-off, idempotent, reusable. Follows the existing one-off-script pattern
(`scripts/seed-*.ts`, `@/` imports, run via `npx tsx scripts/resend/provision-resend.ts`).
- **Properties:** iterate `CONTACT_PROPERTIES` (all 14) → `resend.contactProperties.create({ key, type, fallbackValue })`, ignoring "already exists".
- **Global segments:** for each of the 8 `GLOBAL_SEGMENTS`, call `ensureSegment(desc, deps)` from `services/resend/segments` (creates in Resend + upserts `resend_segments`, race/idempotent). Build `deps` = `{ resend: getResendClient(), supabase: <service-role client>, enabled: true }`.
- **Event definition:** create the `campaign.voted` event definition via the Resend Create-Event API (`resend.post('/events', …)` — 6.5.2 has no typed `events`), ignoring "already exists". (Exact path/body verified during planning.)
- **Output:** a clear created-vs-already-existed summary; non-zero exit on hard failure.
- **Safety:** read-only-to-the-app; only writes Resend definitions + the `resend_segments` cache. No env flag needed (running it IS the opt-in), but it must target the intended workspace (the `RESEND_API_KEY` in the shell).

### 2. Setup + E2E checklist (doc — PR A)
A checklist doc (e.g. `docs/runbooks/resend-phase1.5-e2e.md`) covering, in order:
1. Run the provisioning script against the **testnet** Resend workspace.
2. In the Resend dashboard, create ONE automation triggered on the `campaign.voted` event, sending ONE test email template whose subject/body is **deliberately distinct** (e.g. a "🧪 via Resend" marker) so it can't be confused with the existing edge-function email.
3. Set `DEBUG_RESEND_SYNC=true` on testnet.
4. Cast a real vote on testnet; verify: contact created **audience-less**; the 4 segments (`All Voters`, `{Guest} {Podcast} Voters`, `{Podcast} Supporters`, `{Guest} Supporters`) contain it; `campaign.voted` in the Events log; `resend_segments` rows present; the distinct Resend email arrives.
5. **Decision point:** if `contacts.create` errors that an audience is required, add the `ART_OF_DIALOGOS_AUDIENCE_ID` fallback in `services/resend/contacts.ts` (`create` + `update`), re-run, re-verify.
6. Note results; only then proceed to PR B.

### 3. Email-disable migration (code — PR B, after E2E)
New migration recreating `call_nomination_signature_notifications()` from
`20260512090002_…` with **only** the `nomination-signatures-email-sender` `net.http_post`
removed (Slack + both in-app paths unchanged) — exactly as scoped in the Phase 1 spec
(component 5). Verify with `grep -c` (email `0`, slack `1`, inapp `1`) and
`MIGRATION_BASE=dLogos npm run migrations:check-order`. The edge function is left in place
but no longer invoked (full deletion is later tech debt).

## Sequencing
Branch off `develop` → **PR A** (provisioning script + checklist) → merge → run script on
testnet + dashboard setup + **E2E** → **PR B** (disable migration) → merge. Update the
architecture doc's phasing note as each lands. (This plan covers PR A's code; PR B is a
small follow-up authored once E2E is green.)

## Non-goals (Phase 1.5)
- The Phase-2 deploy/CI automation of the provisioning script (this is the manual,
  reusable seed of it).
- Other events, `supporter_type`, `total_*`, the ops-runner move — later phases.
- Authoring the production automations/templates (marketing owns them; Phase 1.5 ships only
  the one distinct **test** automation/template, built in the dashboard).

## Tradeoffs & notes
- **Script needs Supabase service-role** (to record global segments in `resend_segments`).
  Worth it: reusing `ensureSegment` is the single source of create+record logic and avoids
  the duplicate-segment drift a Resend-only create would cause.
- **Double email during E2E** is expected and intentional: on testnet both the legacy
  edge-function email and the new Resend automation fire — the distinct template is how we
  tell them apart. The legacy one is removed only in PR B.
- **Event-definition creation via generic `post`** because 6.5.2 lacks a typed `events`
  surface; the exact endpoint is confirmed in the plan.
