# Resend `campaign.boosted` Event Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Wire the `campaign.boosted` Resend event so that a successfully-paid nomination boost syncs the booster to Resend with the booster segments — firing exactly once, on the first `pending → paid` transition.

**Architecture:** Boosts are recorded in `nomination_boosts` (created `pending` at checkout, flipped to `paid` by the Stripe `checkout.session.completed` webhook). Add one dynamic segment factory + one `EVENT_REGISTRY` entry, then fire `submitSupporterEvent(campaign.boosted)` from the webhook — but only when the update actually transitions a still-`pending` row to `paid` (idempotent against Stripe's webhook retries). The Foundation enricher fills all 14 properties; this PR only adds segments + firing.

**Tech Stack:** TypeScript; `constants/resend/` shared registry; Next.js Stripe webhook (`pages/api/v2/stripe/webhook.ts`, which has a Jest test); ops-runner consumes the event generically (no worker change).

Third Phase-4 per-event PR. Spec: `docs/superpowers/specs/2026-06-25-resend-phase4-supporter-events-design.md` (§2 segment rule, §3 firing table). Decision: **boosts only** (`nomination_boosts` paid) — pledges are a separate model, out of scope.

## Global Constraints

- `constants/resend/` files import only sibling registry files / zod — never app/worker code, SDKs, or `@/`.
- ops-runner is TDD; keep `cd ops-runner && npm test && npm run typecheck` green.
- Never inline a Resend event/segment name — import the constant.
- Resend sync is gated solely by `DEBUG_RESEND_SYNC` (worker env); nothing here changes gating.
- `sourceId` for boosts is `boosted:<boostId>` (the ops-runner dedupe key — second line of defense against webhook retries).
- Boosts always have full nomination context (guest + podcast); no optional-payload handling needed here.
- Fire must be best-effort and OFF the webhook's critical path (`runInBackground`) so a Resend hiccup never affects the 200 the webhook returns to Stripe.
- Branch: `feature/resend-campaign-boosted` (already created off fresh `develop`). PR targets `develop`.

---

### Task 1: Registry — `campaignBoosters` segment + `campaign.boosted` event entry

**Files:**
- Modify: `constants/resend/segments.ts`
- Modify: `constants/resend/events.ts`
- Test: `ops-runner/src/__tests__/resendRegistry.test.ts`

**Interfaces:**
- Produces: `DYNAMIC_SEGMENTS.campaignBoosters(p)` → key `campaign:${p.guest.slug}_${p.podcast.slug}:boosters`, name `${p.guest.name} × ${p.podcast.name} — Boosters`; and `EVENT_REGISTRY["campaign.boosted"]` with globals `[ALL_BOOSTERS, HIGH_INTENT_SUPPORTERS]`, dynamics `["campaignBoosters","podcast","guest"]`.

- [ ] **Step 1: Write the failing test**

In `ops-runner/src/__tests__/resendRegistry.test.ts`, add (next to the `comment.added is wired` test):
```ts
it("campaign.boosted is wired with booster + supporter segments", () => {
  const entry = EVENT_REGISTRY[RESEND_EVENTS.CAMPAIGN_BOOSTED];
  expect(entry).toBeDefined();
  expect(entry.resendEvent).toBe(RESEND_EVENTS.CAMPAIGN_BOOSTED);
  expect(entry.globalSegments.map((s) => s.key)).toEqual([
    GLOBAL_SEGMENTS.ALL_BOOSTERS.key,
    GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS.key,
  ]);
  expect(entry.dynamicSegments).toEqual(["campaignBoosters", "podcast", "guest"]);
  const seg = DYNAMIC_SEGMENTS.campaignBoosters(SAMPLE);
  expect(seg.key).toBe("campaign:michael-saylor-ab12cd_joe-rogan-experience:boosters");
  expect(seg.name).toBe("Michael Saylor × Joe Rogan Experience — Boosters");
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest resendRegistry -t "campaign.boosted is wired"`
Expected: FAIL — entry/factory missing.

- [ ] **Step 3: Add the `campaignBoosters` factory**

In `constants/resend/segments.ts`, inside `DYNAMIC_SEGMENTS` (after `campaignCommenters`):
```ts
  campaignBoosters: (p: SupporterPayload): SegmentDescriptor => ({
    key: `campaign:${p.guest.slug}_${p.podcast.slug}:boosters`,
    name: `${p.guest.name} × ${p.podcast.name} — Boosters`,
  }),
```

- [ ] **Step 4: Add the `campaign.boosted` registry entry**

In `constants/resend/events.ts`, add to `EVENT_REGISTRY`:
```ts
  [RESEND_EVENTS.CAMPAIGN_BOOSTED]: {
    resendEvent: RESEND_EVENTS.CAMPAIGN_BOOSTED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_BOOSTERS, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS],
    dynamicSegments: ["campaignBoosters", "podcast", "guest"],
  },
```

- [ ] **Step 5: Run the registry tests to verify they pass**

Run: `cd ops-runner && npx jest resendRegistry`
Expected: PASS.

- [ ] **Step 6: Typecheck + commit**

Run: `cd ops-runner && npm run typecheck` (clean).
```bash
git add constants/resend/segments.ts constants/resend/events.ts ops-runner/src/__tests__/resendRegistry.test.ts
git commit -m "feat(resend): register campaign.boosted event + campaignBoosters segment"
```

---

### Task 2: Fire `campaign.boosted` from the Stripe webhook on the `pending → paid` transition

**Files:**
- Modify: `pages/api/v2/stripe/webhook.ts` (`handleNominationBoostCheckoutCompleted`, ~lines 240-271; add imports)
- Test: `pages/api/v2/stripe/__tests__/webhook.test.ts`

**Interfaces:**
- Consumes: `submitSupporterEvent`, `runInBackground` from `@/services/opsRunner`; `RESEND_EVENTS` from `@/constants/resend`; the module-level `supabase` (service-role) client already in the file.

- [ ] **Step 1: Confirm the columns + add imports**

`nomination_boosts` columns used: `id, email, nominee_profile_id, podcast_id, profile_id, status, paid_at`. (`nominee_profile_id` was added by `20260610100008`; `email` and `profile_id` are nullable.) Verify quickly:
```bash
grep -rniE "nominee_profile_id" supabase/migrations | grep -i nomination_boosts | head
```
Add near the top of `pages/api/v2/stripe/webhook.ts`:
```ts
import { submitSupporterEvent, runInBackground } from "@/services/opsRunner";
import { RESEND_EVENTS } from "@/constants/resend";
```

- [ ] **Step 2: Write the failing test(s)**

In `pages/api/v2/stripe/__tests__/webhook.test.ts`, mock the ops-runner surface (add to the existing `jest.mock` block list):
```ts
jest.mock("@/services/opsRunner", () => ({
  submitSupporterEvent: jest.fn().mockResolvedValue({ jobId: "j", deduped: false }),
  runInBackground: (p: Promise<unknown>) => p, // await inline so the test can assert the fire
}));
```
Extend `mockSupabase` so a `nomination_boosts` `.update().eq().eq().select()` chain resolves to a row, and `profiles`/`podcasts` `.select().eq().maybeSingle()` resolve guest/podcast. Use a table-aware `from`:
```ts
const updateChain = (rows: any[]) => ({
  update: () => ({ eq: () => ({ eq: () => ({ select: async () => ({ data: rows, error: null }) }) }) }),
});
// in mockSupabase.from, branch on table name: "nomination_boosts" → updateChain([...]); "profiles" → guest maybeSingle; "podcasts" → pod maybeSingle.
```
Add two tests (a `describe("nomination boost → campaign.boosted")` block keeps it isolated from the pledge test):
1. **Fires on first paid transition:** dispatch a `checkout.session.completed` event with `metadata.type="nomination_boost"`, `metadata.boost_id="b1"`, `payment_status="paid"`; the update returns one row `{ id:"b1", email:"B@x.com", nominee_profile_id:"g1", podcast_id:"p1", profile_id:"u1", paid_at:"2026-06-26T00:00:00.000Z" }`; guest resolves `{ slug:"guest-a", first_name:"Guest", last_name:"A", x_handle:null }`; podcast resolves `{ slug:"pod-b", name:"Pod B" }`. Assert `submitSupporterEvent` was called once with `eventKey: "campaign.boosted"`, `sourceId: "boosted:b1"`, and a payload with `email:"b@x.com"`, `guest.slug:"guest-a"`, `podcast.slug:"pod-b"`.
2. **Does NOT fire on a retry / already-paid:** same event but the update returns `data: []` (no still-pending row matched). Assert `submitSupporterEvent` was NOT called.

Run: `cd .. ; npx jest pages/api/v2/stripe/__tests__/webhook.test.ts` (from repo root) → Expected: FAIL (handler doesn't fire yet).
(If wiring the table-aware mock cleanly into the existing global `mockSupabase` risks breaking the existing pledge test, give the new `describe` block its own `beforeEach` that swaps `mockSupabase.from`'s implementation and restores it after — do NOT weaken the pledge test.)

- [ ] **Step 3: Implement the transition-gated fire**

Replace the body of `handleNominationBoostCheckoutCompleted` (the update block at ~259-270) with:
```ts
  const isPaid = session.payment_status === "paid";

  const { data: updatedRows, error } = await supabase
    .from("nomination_boosts")
    .update({
      status: isPaid ? "paid" : "failed",
      stripe_payment_intent_id: paymentIntentId,
      paid_at: isPaid ? new Date().toISOString() : null,
    })
    .eq("id", boostId)
    .eq("status", "pending") // only the first transition flips a still-pending row → idempotent on retries
    .select("id, email, nominee_profile_id, podcast_id, profile_id, paid_at");

  if (error) {
    console.error("Error updating nomination_boost after checkout:", error);
    return;
  }

  const boost = updatedRows?.[0];
  // Best-effort Resend sync — only on the first pending→paid transition, with a known email + full context.
  if (isPaid && boost?.email && boost.nominee_profile_id && boost.podcast_id) {
    const occurredAt = boost.paid_at ?? new Date().toISOString();
    const fireResend = async () => {
      const [{ data: guest }, { data: pod }] = await Promise.all([
        supabase.from("profiles").select("slug, first_name, last_name, x_handle").eq("id", boost.nominee_profile_id).maybeSingle(),
        supabase.from("podcasts").select("name, slug").eq("id", boost.podcast_id).maybeSingle(),
      ]);
      if (!guest?.slug || !pod?.slug || !pod?.name) return;
      const guestName =
        [guest.first_name, guest.last_name].filter(Boolean).join(" ").trim() ||
        guest.x_handle ||
        guest.slug;
      await submitSupporterEvent({
        eventKey: RESEND_EVENTS.CAMPAIGN_BOOSTED,
        sourceId: `boosted:${boost.id}`,
        payload: {
          email: boost.email.toLowerCase(),
          userId: boost.profile_id ?? null,
          occurredAt,
          guest: { slug: guest.slug, name: guestName },
          podcast: { slug: pod.slug, name: pod.name },
        },
      });
    };
    runInBackground(fireResend());
  }
```
(This gates the whole update on `status='pending'`. A Stripe retry of `checkout.session.completed` then matches 0 rows → no redundant write and no second fire. The previously-unconditional re-write of `stripe_payment_intent_id`/`paid_at` on a retry is dropped — harmless, those are already set from the first call.)

- [ ] **Step 4: Run the tests + typecheck**

Run: `cd .. && npx jest pages/api/v2/stripe/__tests__/webhook.test.ts` → Expected: PASS (both new tests + the existing pledge test).
Run: `npx tsc --noEmit` (repo root) → Expected: clean. (If the inferred payload type is rejected, annotate `const payload: SupporterPayload = …` via `import type { SupporterPayload } from "@/constants/resend"`.)

- [ ] **Step 5: Commit**

```bash
git add "pages/api/v2/stripe/webhook.ts" "pages/api/v2/stripe/__tests__/webhook.test.ts"
git commit -m "feat(resend): fire campaign.boosted on first pending→paid boost transition"
```

---

### Task 3: Docs + full green check

**Files:**
- Modify: `docs/archive/resend/architecture.md`
- Modify: `docs/runbooks/resend-maintainers.md` (if it carries per-event live/pending status)

- [ ] **Step 1: Update the architecture doc**

Mark `campaign.boosted` LIVE (one/two lines, do not flood): fires from the Stripe `checkout.session.completed` webhook on the first `pending → paid` transition; segments All Boosters + High Intent + `{Guest} × {Podcast} — Boosters` + Guest/Podcast Supporters; `sourceId` `boosted:<boostId>`; boosts only (pledges out of scope). Match the doc's existing per-event structure; bump the "N events declared, not live" count.

- [ ] **Step 2: Maintainers runbook (if applicable)**

Read `docs/runbooks/resend-maintainers.md`; if it marks `campaign_boosted_thanks` as pending, flip to live. Otherwise leave unchanged and say so.

- [ ] **Step 3: Full green check**

```bash
cd ops-runner && npm test && npm run typecheck
cd .. && npx tsc --noEmit
```
Expected: worker suite green (the `bootstrapResend` event-count assertion is registry-driven → now expects 3 event definitions automatically); both typechecks clean. No migration.

- [ ] **Step 4: Commit**

```bash
git add docs/archive/resend/architecture.md docs/runbooks/resend-maintainers.md
git commit -m "docs(resend): campaign.boosted is live (Stripe boost webhook)"
```

---

## Self-Review notes

- **Spec coverage:** §2 (full nomination context: All Boosters + High Intent + campaignBoosters + guest + podcast) → Task 1; §3 (fire from the boost webhook with `sourceId` `boosted:<id>`) → Task 2; provisioning auto-covers the new event (bootstrap iterates `EVENT_REGISTRY`); global segments already exist; `campaign_boosted_thanks` already declared in `BASE_AUTOMATIONS`.
- **Idempotency** is the crux: the update is gated on `status='pending'` and returns the row, so the fire happens exactly once per boost; the ops-runner `boosted:<id>` dedupe is a second guard. Both are tested.
- **No worker change, no migration:** the dynamic segment is created lazily; `recordSupporterEvent` is generic.
- **Best-effort:** the fire is wrapped in `runInBackground` so it never delays/breaks the webhook's response to Stripe; a missing email or guest/podcast simply skips.
- **Out of scope:** pledges (`podcast_pledges`), refunds (`charge.refunded` → status `refunded`; no event), failed/expired checkouts (no fire — guarded by `isPaid` + the returned row).
