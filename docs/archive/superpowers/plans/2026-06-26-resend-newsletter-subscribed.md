# Resend `newsletter.subscribed` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Wire the `newsletter.subscribed` Resend event so a newsletter signup syncs the subscriber into the global-contact + **Newsletter Subscribers** segment model — **added as a gated trigger** on top of the existing `subscribe.ts` behavior (which is left untouched).

**Architecture:** `pages/api/v2/newsletter/subscribe.ts` already creates a Resend contact directly (Next-side, hardcoded audience). Per the program decision we **do not rewrite it**; we only **add** a fire-and-forget `submitSupporterEvent(newsletter.subscribed)` after a genuinely new subscribe. That trigger goes through the ops-runner pipeline gated solely by `DEBUG_RESEND_SYNC` (no bypass — the `alwaysOn` mechanism was removed). Newsletter has **no campaign context** — just an email — so the event joins only the **Newsletter Subscribers** global segment; the Foundation enricher fills the rest (`supporter_type = newsletter_subscriber`, zero counts, empty campaign fields). The guest/podcast-optional payload + the route `validate()` relaxation already landed (question/topic PR).

**Tech Stack:** TypeScript; `constants/resend/` shared registry; Next.js newsletter route; ops-runner consumes the event generically (no worker change).

Sixth (final) Phase-4 per-event PR. Spec: `docs/superpowers/specs/2026-06-25-resend-phase4-supporter-events-design.md`. After this, all user-action events are wired (`milestone.reached` is excluded — a system event, not a user action).

## Global Constraints

- `constants/resend/` imports only sibling registry files / zod — never app/worker code, SDKs, or `@/`.
- ops-runner is TDD; keep `cd ops-runner && npm test && npm run typecheck` green.
- Never inline a Resend event/segment name — import the constant.
- Resend sync is gated solely by `DEBUG_RESEND_SYNC`; the newsletter trigger is gated like every other event (no bypass).
- **Do NOT modify the existing `subscribe.ts` direct-audience call** — only ADD the trigger. (The "subscription talks to Resend directly, ungated" item stays in tech-debt.)
- `sourceId`: `newsletter:<lowercased-email>`.
- **Build hygiene:** no `eslint-disable`; avoid `as any` (typed shapes). Green checks run `npm run build`, not just `tsc`+`jest`.
- Branch: `feature/resend-newsletter-subscribed` (already created off fresh `develop`). PR targets `develop`.

---

### Task 1: Registry — `newsletter.subscribed` event entry

**Files:**
- Modify: `constants/resend/events.ts`
- Test: `ops-runner/src/__tests__/resendRegistry.test.ts`

**Interfaces:**
- Produces: `EVENT_REGISTRY["newsletter.subscribed"]` = globals `[NEWSLETTER_SUBSCRIBERS]`, dynamics `[]` (no campaign context). No new segment factory.

- [ ] **Step 1: Write the failing test**

In `ops-runner/src/__tests__/resendRegistry.test.ts`, add (next to the other event-wiring tests):
```ts
it("newsletter.subscribed is wired with only the Newsletter Subscribers global", () => {
  const entry = EVENT_REGISTRY[RESEND_EVENTS.NEWSLETTER_SUBSCRIBED];
  expect(entry).toBeDefined();
  expect(entry.resendEvent).toBe(RESEND_EVENTS.NEWSLETTER_SUBSCRIBED);
  expect(entry.globalSegments.map((s) => s.key)).toEqual([GLOBAL_SEGMENTS.NEWSLETTER_SUBSCRIBERS.key]);
  expect(entry.dynamicSegments).toEqual([]);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest resendRegistry -t "newsletter.subscribed is wired"`
Expected: FAIL — entry missing.

- [ ] **Step 3: Add the registry entry**

In `constants/resend/events.ts`, add to `EVENT_REGISTRY`:
```ts
  [RESEND_EVENTS.NEWSLETTER_SUBSCRIBED]: {
    resendEvent: RESEND_EVENTS.NEWSLETTER_SUBSCRIBED,
    globalSegments: [GLOBAL_SEGMENTS.NEWSLETTER_SUBSCRIBERS],
    dynamicSegments: [],
  },
```

- [ ] **Step 4: Run the registry tests + typecheck**

Run: `cd ops-runner && npx jest resendRegistry && npm run typecheck`
Expected: PASS, clean. (The generic "every event references valid…" test now also exercises `newsletter.subscribed`; an empty `dynamicSegments` array iterates zero factories — fine.)

- [ ] **Step 5: Commit**

```bash
git add constants/resend/events.ts ops-runner/src/__tests__/resendRegistry.test.ts
git commit -m "feat(resend): register newsletter.subscribed event (Newsletter Subscribers segment)"
```

---

### Task 2: Add the gated `newsletter.subscribed` trigger to `subscribe.ts`

**Files:**
- Modify: `pages/api/v2/newsletter/subscribe.ts`

**Interfaces:**
- Consumes: `submitSupporterEvent`, `runInBackground` from `@/services/opsRunner`; `RESEND_EVENTS` from `@/constants/resend`. In scope: `email`, `firstName`, `lastName` (request body).

- [ ] **Step 1: Add the imports**

At the top of `pages/api/v2/newsletter/subscribe.ts`:
```ts
import { submitSupporterEvent, runInBackground } from "@/services/opsRunner";
import { RESEND_EVENTS } from "@/constants/resend";
```

- [ ] **Step 2: Fire on a genuinely NEW subscribe only**

In the success path — the block that returns `"Successfully subscribed to Art of Dialogos!"` after `resend.contacts.create` succeeds with no error (currently around lines 98-104) — add a best-effort trigger **before** that `return`. Do NOT add it to the `"already exists"` early-return (lines ~85-90) — re-subscribes must not re-fire the welcome:
```ts
    const lowered = email.toLowerCase();
    runInBackground(
      submitSupporterEvent({
        eventKey: RESEND_EVENTS.NEWSLETTER_SUBSCRIBED,
        sourceId: `newsletter:${lowered}`,
        payload: {
          email: lowered,
          firstName: firstName || undefined,
          lastName: lastName || undefined,
          occurredAt: new Date().toISOString(),
        },
      })
    );
```
(No `guest`/`podcast` — both are optional on `SupporterPayload` since the question/topic PR, and the ops-runner route `validate()` accepts guest/podcast-less payloads.) Leave the existing `resend.contacts.create(... ART_OF_DIALOGOS_AUDIENCE_ID ...)` call and every other line of the route exactly as-is.

- [ ] **Step 3: Checks**

Run: `npx tsc --noEmit` (repo root) → clean. (Annotate `const payload: SupporterPayload` from `@/constants/resend` if the inferred type is rejected.)
Run: `npx next lint` → no new errors. No `eslint-disable`.
(There is no unit-test harness for this public route; verification is typecheck + lint + build + the testnet/prod E2E. The gate means the worker path only syncs when `DEBUG_RESEND_SYNC` is on.)

- [ ] **Step 4: Commit**

```bash
git add "pages/api/v2/newsletter/subscribe.ts"
git commit -m "feat(resend): fire gated newsletter.subscribed trigger on a new subscribe"
```

---

### Task 3: Docs + full green check (incl. build)

**Files:**
- Modify: `docs/archive/resend/architecture.md`
- Modify: `docs/runbooks/resend-maintainers.md`
- Modify: `docs/tech-debt.md`

- [ ] **Step 1: Architecture doc**

Mark `newsletter.subscribed` LIVE (brief): an **added, gated** trigger from `subscribe.ts` (the existing direct-audience call is untouched) → ops-runner pipeline (single `DEBUG_RESEND_SYNC` gate); joins only the **Newsletter Subscribers** global segment (no campaign context); `sourceId` `newsletter:<email>`; fires on a new subscribe only (not on "already subscribed"). Update the phasing/weakness note: **all user-action events are now wired**; only `milestone.reached` (a system event, out of scope) remains undeclared. READ the doc first; match its structure; don't flood.

- [ ] **Step 2: Maintainers runbook**

In `docs/runbooks/resend-maintainers.md`, flip `newsletter_subscribed_welcome` / `newsletter.subscribed` to `*(live)*` (matching the other rows), and update the "Live today" line to note only `milestone.reached` remains.

- [ ] **Step 3: Tech-debt**

In `docs/tech-debt.md`, add a brief note under the Resend section: **newsletter segment backfill gap** — the trigger fires only on a *new* subscribe, so contacts already in the Art-of-Dialogos audience before this shipped (and re-subscribers hitting "already exists") are not added to the `Newsletter Subscribers` segment until a one-shot backfill runs. Acceptable for now; fold into the planned prod backfill. (Leave the existing "subscription talks to Resend directly, ungated" item as-is — it's still true.)

- [ ] **Step 4: Full green check (authoritative)**

```bash
cd ops-runner && npm test && npm run typecheck
cd .. && npx tsc --noEmit
npm run build
```
Expected: worker green (`bootstrapResend` is registry-driven → now expects 7 event definitions: vote, comment, boost, share, question, topic, newsletter); both typechecks clean; **`npm run build` exit 0, no "Failed to compile"**. No migration. STOP + report if the build fails.

- [ ] **Step 5: Commit**

```bash
git add docs/archive/resend/architecture.md docs/runbooks/resend-maintainers.md docs/tech-debt.md
git commit -m "docs(resend): newsletter.subscribed live (gated trigger); note segment backfill gap"
```

---

## Self-Review notes

- **Spec coverage:** newsletter is a global-only event (Newsletter Subscribers; no campaign context) → Task 1; gated trigger added to `subscribe.ts` without rewriting it → Task 2; provisioning auto-covers the event (bootstrap iterates `EVENT_REGISTRY`); the global segment already exists; `newsletter_subscribed_welcome` already in `BASE_AUTOMATIONS`.
- **Decisions honored:** single `DEBUG_RESEND_SYNC` gate (no `alwaysOn` bypass); the existing ungated direct-audience call is left untouched (tech-debt); fire on a *new* subscribe only (no re-welcome).
- **No worker change, no migration:** `recordSupporterEvent` is generic; the enricher returns `newsletter_subscriber` for a contact with zero actions.
- **Known gap (recorded):** pre-existing audience contacts aren't segmented until a backfill — noted in tech-debt.
- **Completes the program:** after this, every user-action event (vote, comment, boost, share, question, topic, newsletter) is wired; `milestone.reached` stays out of scope.
