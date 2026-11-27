# Resend `campaign.shared` Event Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Wire the `campaign.shared` Resend event so that sharing a guest nomination syncs the sharer to Resend with the sharer segments — fired server-side from the `nomination-shares` route (the chokepoint `useShare` already calls), only on a genuinely new share row and only when the sharer's email is resolvable.

**Architecture:** `hooks/useShare.ts` already fire-and-forgets every guest-share platform to `POST /api/v2/nomination-shares`, which inserts a `nomination_shares` row (idempotent: a duplicate `(sharer, podcast, nominee, platform)` is caught and returns `share: null`). Add one dynamic segment factory + one `EVENT_REGISTRY` entry, then fire `submitSupporterEvent(campaign.shared)` from that route's **success path** (reached only on a new insert). The Foundation enricher fills all 14 properties; this PR only adds segments + firing.

**Tech Stack:** TypeScript; `constants/resend/` shared registry; Next.js Pages-Router API route (`pages/api/v2/nomination-shares/index.ts`, which has a Jest test); ops-runner consumes the event generically (no worker change).

Fourth Phase-4 per-event PR. Spec: `docs/superpowers/specs/2026-06-25-resend-phase4-supporter-events-design.md` (§2, §3). Decision: **guest shares with a known email** — anonymous (anon_id-only) and non-guest shares produce no contact and are skipped.

## Global Constraints

- `constants/resend/` files import only sibling registry files / zod — never app/worker code, SDKs, or `@/`.
- ops-runner is TDD; keep `cd ops-runner && npm test && npm run typecheck` green.
- Never inline a Resend event/segment name — import the constant.
- Resend sync is gated solely by `DEBUG_RESEND_SYNC` (worker env); nothing here changes gating.
- `sourceId` for shares is `shared:<shareRowId>` (the ops-runner dedupe key).
- Shares have full nomination context (guest + podcast); no optional-payload handling needed here.
- Fire must be best-effort and off the request path (`runInBackground`).
- **Build hygiene (learned the hard way):** `next build` (Vercel) runs ESLint and fails on errors — including a disable-directive for an unregistered rule. **Do NOT add any `eslint-disable` directive** (esp. `@typescript-eslint/*`, which isn't in the Next config). Green checks here run `npx next lint` / `npm run build`, not just `tsc` + `jest`.
- Branch: `feature/resend-campaign-shared` (already created off fresh `develop`). PR targets `develop`.

---

### Task 1: Registry — `campaignSharers` segment + `campaign.shared` event entry

**Files:**
- Modify: `constants/resend/segments.ts`
- Modify: `constants/resend/events.ts`
- Test: `ops-runner/src/__tests__/resendRegistry.test.ts`

**Interfaces:**
- Produces: `DYNAMIC_SEGMENTS.campaignSharers(p)` → key `campaign:${p.guest.slug}_${p.podcast.slug}:sharers`, name `${p.guest.name} × ${p.podcast.name} — Sharers`; and `EVENT_REGISTRY["campaign.shared"]` with globals `[ALL_SHARERS, HIGH_INTENT_SUPPORTERS]`, dynamics `["campaignSharers","podcast","guest"]`.

- [ ] **Step 1: Write the failing test**

In `ops-runner/src/__tests__/resendRegistry.test.ts`, add (next to the `campaign.boosted is wired` test):
```ts
it("campaign.shared is wired with sharer + supporter segments", () => {
  const entry = EVENT_REGISTRY[RESEND_EVENTS.CAMPAIGN_SHARED];
  expect(entry).toBeDefined();
  expect(entry.resendEvent).toBe(RESEND_EVENTS.CAMPAIGN_SHARED);
  expect(entry.globalSegments.map((s) => s.key)).toEqual([
    GLOBAL_SEGMENTS.ALL_SHARERS.key,
    GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS.key,
  ]);
  expect(entry.dynamicSegments).toEqual(["campaignSharers", "podcast", "guest"]);
  const seg = DYNAMIC_SEGMENTS.campaignSharers(SAMPLE);
  expect(seg.key).toBe("campaign:michael-saylor-ab12cd_joe-rogan-experience:sharers");
  expect(seg.name).toBe("Michael Saylor × Joe Rogan Experience — Sharers");
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest resendRegistry -t "campaign.shared is wired"`
Expected: FAIL — entry/factory missing.

- [ ] **Step 3: Add the `campaignSharers` factory**

In `constants/resend/segments.ts`, inside `DYNAMIC_SEGMENTS` (after `campaignBoosters`):
```ts
  campaignSharers: (p: SupporterPayload): SegmentDescriptor => ({
    key: `campaign:${p.guest.slug}_${p.podcast.slug}:sharers`,
    name: `${p.guest.name} × ${p.podcast.name} — Sharers`,
  }),
```

- [ ] **Step 4: Add the `campaign.shared` registry entry**

In `constants/resend/events.ts`, add to `EVENT_REGISTRY`:
```ts
  [RESEND_EVENTS.CAMPAIGN_SHARED]: {
    resendEvent: RESEND_EVENTS.CAMPAIGN_SHARED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_SHARERS, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS],
    dynamicSegments: ["campaignSharers", "podcast", "guest"],
  },
```

- [ ] **Step 5: Run the registry tests to verify they pass**

Run: `cd ops-runner && npx jest resendRegistry`
Expected: PASS.

- [ ] **Step 6: Typecheck + commit**

Run: `cd ops-runner && npm run typecheck` (clean).
```bash
git add constants/resend/segments.ts constants/resend/events.ts ops-runner/src/__tests__/resendRegistry.test.ts
git commit -m "feat(resend): register campaign.shared event + campaignSharers segment"
```

---

### Task 2: Fire `campaign.shared` from the nomination-shares route on a new insert

**Files:**
- Modify: `pages/api/v2/nomination-shares/index.ts`
- Test: `pages/api/v2/nomination-shares/__tests__/index.test.ts`

**Interfaces:**
- Consumes: `submitSupporterEvent`, `runInBackground` from `@/services/opsRunner`; `RESEND_EVENTS` from `@/constants/resend`; `resolveNomineeIdentifier` from `@/services/nomineeProfileService`. In scope at the success path: `userProfileId` (sharer profile id, nullable), `sharer_email`, `podcast_id`, `x_handle`, the request-scoped `supabase` client, and the inserted `share` row (`id`, `created_at`).

- [ ] **Step 1: Add the imports**

At the top of `pages/api/v2/nomination-shares/index.ts`:
```ts
import { submitSupporterEvent, runInBackground } from "@/services/opsRunner";
import { RESEND_EVENTS } from "@/constants/resend";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
```

- [ ] **Step 2: Write the failing test(s)**

In `pages/api/v2/nomination-shares/__tests__/index.test.ts`:
- Add mocks: `jest.mock("@/services/opsRunner", () => ({ submitSupporterEvent: jest.fn().mockResolvedValue({ jobId:"j", deduped:false }), runInBackground: (p) => p }))` and `jest.mock("@/services/nomineeProfileService", () => ({ resolveNomineeIdentifier: jest.fn() }))`.
- Extend the existing `createBackendSupabaseClient` mock's table-aware `from(t)` so that, besides the existing `podcasts` existence check and the `nomination_shares` insert, it also serves: `profiles` `.select("email").eq().maybeSingle()` → `{ data: { email }, error: null }`, and `podcasts` `.select("name, slug").eq().maybeSingle()` → `{ data: { name, slug }, error: null }`. Make the `nomination_shares` insert `.select(...).single()` configurable to return either a row or a 23505 error.
- Add tests (keep the two existing tests green — "records an anonymous share via anon_id" and "rejects a share with no identity component"):
  1. **Fires for an authenticated sharer on a new insert:** `getAllAuthUserProfileId` → `"u1"`; insert returns `{ id:"s1", created_at:"2026-06-26T00:00:00.000Z", ... }`; `profiles.email` → `"S@x.com"`; `resolveNomineeIdentifier` → `{ slug:"guest-a", first_name:"Guest", last_name:"A", x_handle:null }`; `podcasts` read → `{ slug:"pod-b", name:"Pod B" }`. Assert `submitSupporterEvent` called once with `eventKey:"campaign.shared"`, `sourceId:"shared:s1"`, payload `email:"s@x.com"`, `userId:"u1"`, `guest.slug:"guest-a"`, `podcast.slug:"pod-b"`.
  2. **Does NOT fire on a duplicate share:** insert returns a `{ code:"23505" }` error (route returns `share:null`, 201). Assert `submitSupporterEvent` NOT called.
  3. **Does NOT fire for an anon_id-only share (no email):** anonymous (`getAllAuthUserProfileId` → null), body has `anon_id` but no `sharer_email`; insert returns a new row. Assert `submitSupporterEvent` NOT called (no email to key a contact).

Run: `cd .. && npx jest pages/api/v2/nomination-shares/__tests__/index.test.ts` → Expected: FAIL (route doesn't fire yet). Keep the existing two tests passing.

- [ ] **Step 3: Implement the fire on the success path**

In `pages/api/v2/nomination-shares/index.ts`, immediately BEFORE the final `return res.status(201).json(successResponse({ share }));` (the success return after a successful insert), add:
```ts
    // Best-effort Resend sync — reached only on a genuinely new share row (the dup/error
    // paths returned earlier). Fires only when the sharer's email is resolvable;
    // anon_id-only shares have no contact to create and are skipped.
    const fireResend = async () => {
      let email: string | null = userProfileId ? null : (sharer_email ?? null);
      if (userProfileId) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("email")
          .eq("id", userProfileId)
          .maybeSingle();
        email = (prof as { email?: string | null } | null)?.email ?? null;
      }
      if (!email) return;

      const [guest, podRes] = await Promise.all([
        resolveNomineeIdentifier(x_handle),
        supabase.from("podcasts").select("name, slug").eq("id", podcast_id).maybeSingle(),
      ]);
      const pod = podRes.data as { name?: string; slug?: string } | null;
      if (!guest?.slug || !pod?.slug || !pod?.name) return;

      const guestName =
        [guest.first_name, guest.last_name].filter(Boolean).join(" ").trim() ||
        guest.x_handle ||
        guest.slug;

      await submitSupporterEvent({
        eventKey: RESEND_EVENTS.CAMPAIGN_SHARED,
        sourceId: `shared:${share.id}`,
        payload: {
          email: email.toLowerCase(),
          userId: userProfileId ?? null,
          occurredAt: share.created_at ?? new Date().toISOString(),
          guest: { slug: guest.slug, name: guestName },
          podcast: { slug: pod.slug, name: pod.name },
        },
      });
    };
    runInBackground(fireResend());
```

- [ ] **Step 4: Run the tests + checks**

Run: `cd .. && npx jest pages/api/v2/nomination-shares/__tests__/index.test.ts` → Expected: PASS (3 new + 2 existing).
Run: `npx tsc --noEmit` (repo root) → clean. (Annotate `const payload: SupporterPayload = …` from `@/constants/resend` if needed.)
Run: `npx next lint` → no NEW errors (do not add eslint-disable to silence anything).

- [ ] **Step 5: Commit**

```bash
git add "pages/api/v2/nomination-shares/index.ts" "pages/api/v2/nomination-shares/__tests__/index.test.ts"
git commit -m "feat(resend): fire campaign.shared on a new nomination share with a known email"
```

---

### Task 3: Docs + full green check (incl. build)

**Files:**
- Modify: `docs/archive/resend/architecture.md`
- Modify: `docs/runbooks/resend-maintainers.md` (if it carries per-event live/pending status)

- [ ] **Step 1: Update the architecture doc**

Mark `campaign.shared` LIVE (one/two lines, do not flood): fires from the `nomination-shares` route (the server chokepoint `useShare` calls) on a new share row when the sharer's email is resolvable; segments All Sharers + High Intent + `{Guest} × {Podcast} — Sharers` + Guest/Podcast Supporters; `sourceId` `shared:<shareId>`; anon_id-only shares skipped. Match the doc's per-event structure; bump the "N events declared, not live" count.

- [ ] **Step 2: Maintainers runbook (if applicable)**

Read `docs/runbooks/resend-maintainers.md`; if it marks `campaign_shared_thanks` as pending, flip to live. Otherwise leave unchanged and say so.

- [ ] **Step 3: Full green check (authoritative — includes the Vercel-equivalent build)**

```bash
cd ops-runner && npm test && npm run typecheck
cd .. && npx tsc --noEmit
npm run build
```
Expected: worker suite green (the `bootstrapResend` event-count assertion is registry-driven → now expects 4 event definitions automatically); both typechecks clean; **`npm run build` completes with exit 0 and no "Failed to compile"** (this catches the ESLint-error class that `tsc`+`jest` miss). No migration. If `npm run build` reports "Failed to compile", STOP and report the exact error.

- [ ] **Step 4: Commit**

```bash
git add docs/archive/resend/architecture.md docs/runbooks/resend-maintainers.md
git commit -m "docs(resend): campaign.shared is live (nomination-shares chokepoint)"
```

---

## Self-Review notes

- **Spec coverage:** §2 (full nomination context: All Sharers + High Intent + campaignSharers + guest + podcast) → Task 1; §3 (fire from the nomination-shares route, downstream of `useShare`, with `sourceId` `shared:<id>`, only when email resolvable) → Task 2; provisioning auto-covers the new event (bootstrap iterates `EVENT_REGISTRY`); global segments already exist; `campaign_shared_thanks` already declared in `BASE_AUTOMATIONS`.
- **Why the success path needs no "is new" flag:** the route's duplicate/error branches `return` before the final 201, so reaching the fire means a new row was inserted. The only guard needed is the email-resolvable check.
- **No worker change, no migration:** the dynamic segment is created lazily; `recordSupporterEvent` is generic.
- **Skipped cases (correct):** anon_id-only shares (no email → no contact); the idempotent-duplicate path (no new row → no fire); non-guest shares (podcast/profile/content) never reach this route — `useShare` only persists guest shares here.
- **Build hygiene:** Task 3's `npm run build` is the authoritative Vercel-equivalent check; no `eslint-disable` directives anywhere in this PR.
