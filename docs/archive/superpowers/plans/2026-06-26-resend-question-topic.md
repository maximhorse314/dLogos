# Resend `question.asked` + `topic.suggested` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Wire `question.asked` and `topic.suggested` so that creating a topic syncs the supporter to Resend with **scope-aware** segments — and, since topics can target a podcast-only or a speaker-only, make the supporter payload's `guest`/`podcast` **optional** and derive segments from whatever context is present.

**Architecture:** A "topic" is a `topics` row; `topics.type` (`question` | `statement`) picks the event. The current client sends clean context — `podcast_id` (→ podcast) and `speaker_x_handle` (→ guest) — and never sets the legacy `nomination_id`. So context = up to one guest + up to one podcast. This PR (1) makes `SupporterPayload.guest`/`.podcast` optional and the segment factories null-safe + scope-aware, (2) adds the two event entries, (3) fires from the topics route. The Foundation enricher fills all 14 properties.

**Tech Stack:** TypeScript; `constants/resend/` shared registry (app↔worker); ops-runner worker (segment derivation + route validation); Next.js topics API route.

Fifth Phase-4 per-event PR. Spec: `docs/superpowers/specs/2026-06-25-resend-phase4-supporter-events-design.md` (§2 scope-aware rule, §3 firing). This PR also resolves the tech-debt item "relax the ops-runner route `validate()` for guest/podcast-less payloads".

## Global Constraints

- `constants/resend/` imports only sibling registry files / zod — never app/worker code, SDKs, or `@/`.
- ops-runner is TDD; keep `cd ops-runner && npm test && npm run typecheck` green.
- Never inline a Resend event/segment name — import the constant.
- Resend sync is gated solely by `DEBUG_RESEND_SYNC`; nothing here changes gating.
- `sourceId`: `question:<topicId>` for `question.asked`, `topic:<topicId>` for `topic.suggested`.
- **Scope-aware segment rule (spec §2):** always the global action segment + High Intent; **Guest Supporters** only if a guest is present; **Podcast Supporters** only if a podcast is present; the per-action "campaign" segment keyed to the most specific scope present (guest+podcast → `{Guest} × {Podcast} — …`; podcast-only → `{Podcast} — …`; guest-only → `{Guest} — …`; neither → skipped). No guest and no podcast → only globals.
- **Build hygiene:** `next build` (Vercel) fails on ESLint errors. Do NOT add any `eslint-disable` directive; avoid `as any` (use typed shapes / `as never` in tests). Green checks run `npm run build`, not just `tsc`+`jest`.
- Branch: `feature/resend-question-topic` (already created off fresh `develop`). PR targets `develop`.

---

### Task 1: Optional payload + null-safe / scope-aware segment factories + worker null-filtering + route validate() relaxation + the two event entries

This is the cohesive contract change (app↔worker). It must land together to keep the build green.

**Files:**
- Modify: `constants/resend/types.ts` (make `guest`/`podcast` optional)
- Modify: `constants/resend/segments.ts` (factories return `SegmentDescriptor | null`; add scope-aware question/topic factories)
- Modify: `constants/resend/events.ts` (add `question.asked` + `topic.suggested` entries)
- Modify: `ops-runner/src/services/resend/index.ts` (filter null descriptors; optional-chain the emit)
- Modify: `ops-runner/src/http/routes/resend.ts` (`validate()` no longer requires `guest`/`podcast`)
- Test: `ops-runner/src/__tests__/resendRegistry.test.ts`, `ops-runner/src/__tests__/recordSupporterEvent.test.ts`, `ops-runner/src/__tests__/resendRoute.test.ts`

**Interfaces:**
- Produces: `SupporterPayload.guest?`, `.podcast?` optional; every `DYNAMIC_SEGMENTS.*` factory returns `SegmentDescriptor | null`; new `campaignQuestionAskers` + `campaignTopicSuggesters` scope-aware factories; `EVENT_REGISTRY["question.asked"]` + `["topic.suggested"]`.

- [ ] **Step 1: Make `guest`/`podcast` optional in the payload type**

In `constants/resend/types.ts`, change the `SupporterPayload` interface so guest and podcast are optional:
```ts
  guest?: { slug: string; name: string };
  podcast?: { slug: string; name: string };
```

- [ ] **Step 2: Write the failing factory/registry tests**

In `ops-runner/src/__tests__/resendRegistry.test.ts` add:
```ts
it("guest/podcast factories return null when context is absent", () => {
  const noCtx = { ...SAMPLE, guest: undefined, podcast: undefined };
  expect(DYNAMIC_SEGMENTS.guest(noCtx)).toBeNull();
  expect(DYNAMIC_SEGMENTS.podcast(noCtx)).toBeNull();
  expect(DYNAMIC_SEGMENTS.campaignVoters(noCtx)).toBeNull();
});

it("campaignQuestionAskers is scope-aware", () => {
  const both = SAMPLE;
  const podOnly = { ...SAMPLE, guest: undefined };
  const guestOnly = { ...SAMPLE, podcast: undefined };
  const none = { ...SAMPLE, guest: undefined, podcast: undefined };
  expect(DYNAMIC_SEGMENTS.campaignQuestionAskers(both)).toEqual({
    key: "campaign:michael-saylor-ab12cd_joe-rogan-experience:question_askers",
    name: "Michael Saylor × Joe Rogan Experience — Question Askers",
  });
  expect(DYNAMIC_SEGMENTS.campaignQuestionAskers(podOnly)).toEqual({
    key: "podcast:joe-rogan-experience:question_askers",
    name: "Joe Rogan Experience — Question Askers",
  });
  expect(DYNAMIC_SEGMENTS.campaignQuestionAskers(guestOnly)).toEqual({
    key: "guest:michael-saylor-ab12cd:question_askers",
    name: "Michael Saylor — Question Askers",
  });
  expect(DYNAMIC_SEGMENTS.campaignQuestionAskers(none)).toBeNull();
});

it("question.asked and topic.suggested are wired", () => {
  const q = EVENT_REGISTRY[RESEND_EVENTS.QUESTION_ASKED];
  expect(q.globalSegments.map((s) => s.key)).toEqual([GLOBAL_SEGMENTS.ALL_QUESTION_ASKERS.key, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS.key]);
  expect(q.dynamicSegments).toEqual(["campaignQuestionAskers", "podcast", "guest"]);
  const t = EVENT_REGISTRY[RESEND_EVENTS.TOPIC_SUGGESTED];
  expect(t.globalSegments.map((s) => s.key)).toEqual([GLOBAL_SEGMENTS.ALL_TOPIC_SUGGESTERS.key, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS.key]);
  expect(t.dynamicSegments).toEqual(["campaignTopicSuggesters", "podcast", "guest"]);
});
```
The existing "dynamic segment descriptors are deterministic" test calls each factory with `SAMPLE` (which has guest+podcast) → all non-null, still passes. Run `cd ops-runner && npx jest resendRegistry` → FAIL (factories not null-safe; new factories/entries missing).

- [ ] **Step 3: Make `segments.ts` factories null-safe + add the scope-aware factories**

Rewrite `DYNAMIC_SEGMENTS` in `constants/resend/segments.ts` so every factory returns `SegmentDescriptor | null` and guards its required context. Add a small scope-aware helper to avoid repetition:
```ts
/** A per-action "campaign" segment keyed to the most specific scope present. */
function scopedActionSegment(
  p: SupporterPayload,
  suffix: string,
  label: string
): SegmentDescriptor | null {
  if (p.guest && p.podcast)
    return { key: `campaign:${p.guest.slug}_${p.podcast.slug}:${suffix}`, name: `${p.guest.name} × ${p.podcast.name} — ${label}` };
  if (p.podcast) return { key: `podcast:${p.podcast.slug}:${suffix}`, name: `${p.podcast.name} — ${label}` };
  if (p.guest) return { key: `guest:${p.guest.slug}:${suffix}`, name: `${p.guest.name} — ${label}` };
  return null;
}

export const DYNAMIC_SEGMENTS = {
  podcast: (p: SupporterPayload): SegmentDescriptor | null =>
    p.podcast ? { key: `podcast:${p.podcast.slug}`, name: `${p.podcast.name} Supporters` } : null,
  guest: (p: SupporterPayload): SegmentDescriptor | null =>
    p.guest ? { key: `guest:${p.guest.slug}`, name: `${p.guest.name} Supporters` } : null,
  campaignVoters: (p: SupporterPayload): SegmentDescriptor | null =>
    p.guest && p.podcast ? { key: `campaign:${p.guest.slug}_${p.podcast.slug}:voters`, name: `${p.guest.name} × ${p.podcast.name} — Voters` } : null,
  campaignCommenters: (p: SupporterPayload): SegmentDescriptor | null =>
    p.guest && p.podcast ? { key: `campaign:${p.guest.slug}_${p.podcast.slug}:commenters`, name: `${p.guest.name} × ${p.podcast.name} — Commenters` } : null,
  campaignBoosters: (p: SupporterPayload): SegmentDescriptor | null =>
    p.guest && p.podcast ? { key: `campaign:${p.guest.slug}_${p.podcast.slug}:boosters`, name: `${p.guest.name} × ${p.podcast.name} — Boosters` } : null,
  campaignSharers: (p: SupporterPayload): SegmentDescriptor | null =>
    p.guest && p.podcast ? { key: `campaign:${p.guest.slug}_${p.podcast.slug}:sharers`, name: `${p.guest.name} × ${p.podcast.name} — Sharers` } : null,
  campaignQuestionAskers: (p: SupporterPayload): SegmentDescriptor | null =>
    scopedActionSegment(p, "question_askers", "Question Askers"),
  campaignTopicSuggesters: (p: SupporterPayload): SegmentDescriptor | null =>
    scopedActionSegment(p, "topic_suggesters", "Topic Suggesters"),
} as const;
```
(The vote/boost/comment/share factories now guard `p.guest && p.podcast` — at runtime those events always supply both, so they still return their descriptor; the guard only satisfies the now-optional type.)

- [ ] **Step 4: Add the two event entries**

In `constants/resend/events.ts`, add to `EVENT_REGISTRY`:
```ts
  [RESEND_EVENTS.QUESTION_ASKED]: {
    resendEvent: RESEND_EVENTS.QUESTION_ASKED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_QUESTION_ASKERS, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS],
    dynamicSegments: ["campaignQuestionAskers", "podcast", "guest"],
  },
  [RESEND_EVENTS.TOPIC_SUGGESTED]: {
    resendEvent: RESEND_EVENTS.TOPIC_SUGGESTED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_TOPIC_SUGGESTERS, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS],
    dynamicSegments: ["campaignTopicSuggesters", "podcast", "guest"],
  },
```

- [ ] **Step 5: Worker — filter null descriptors + optional-chain the emit**

In `ops-runner/src/services/resend/index.ts`, update the descriptor build (the `dynamicSegments.map(...)`) to drop nulls, and the emit to optional-chain:
```ts
    const descriptors = [
      ...entry.globalSegments,
      ...entry.dynamicSegments
        .map((kind) => DYNAMIC_SEGMENTS[kind](payload))
        .filter((d): d is SegmentDescriptor => d !== null),
    ];
```
(Import `SegmentDescriptor` from `../../shared` for the type guard.) And:
```ts
    await emitEvent(deps, entry.resendEvent, payload.email, {
      guest: payload.guest?.slug,
      podcast: payload.podcast?.slug,
    });
```

- [ ] **Step 6: Route — relax `validate()`**

In `ops-runner/src/http/routes/resend.ts`, drop the guest/podcast requirement (they're now optional). Change the validation line to:
```ts
  if (typeof p.email !== "string" || typeof p.occurredAt !== "string") return { ok: false };
```

- [ ] **Step 7: Worker tests for the new behavior (write failing, then green)**

- In `ops-runner/src/__tests__/recordSupporterEvent.test.ts`, add a test: a payload with NO guest/podcast (e.g. a context-less `topic.suggested`) writes a contact whose POSTed `segments` come only from the globals (the null dynamics are filtered). Use a registry event with dynamics that resolve null — e.g. call `recordSupporterEvent(RESEND_EVENTS.TOPIC_SUGGESTED, { ...payload, guest: undefined, podcast: undefined }, deps)` and assert `posts[0].segments.length` equals the number of global segments ensured (2), and the emit payload has `guest: undefined, podcast: undefined`.
- In `ops-runner/src/__tests__/resendRoute.test.ts`, add a test: a payload WITHOUT guest/podcast is accepted (status 202, not 400). Adjust the `EVENT_REGISTRY` jest.mock in that file (if present) to include `topic.suggested`.

- [ ] **Step 8: Run all the affected suites + typecheck**

Run: `cd ops-runner && npx jest resendRegistry recordSupporterEvent resendRoute resendContacts && npm run typecheck`
Expected: all PASS, typecheck clean. (Existing vote/comment/boost/share tests still pass — their payloads carry guest+podcast so the factories return non-null.)

- [ ] **Step 9: Commit**

```bash
git add constants/resend/types.ts constants/resend/segments.ts constants/resend/events.ts ops-runner/src/services/resend/index.ts ops-runner/src/http/routes/resend.ts ops-runner/src/__tests__/resendRegistry.test.ts ops-runner/src/__tests__/recordSupporterEvent.test.ts ops-runner/src/__tests__/resendRoute.test.ts
git commit -m "feat(resend): optional guest/podcast payload + scope-aware question/topic segments; register question.asked + topic.suggested"
```

---

### Task 2: Fire `question.asked` / `topic.suggested` from the topics route

**Files:**
- Modify: `pages/api/v2/topics/index.ts` (POST handler, after the topic insert + creator-profile fetch)

**Interfaces:**
- Consumes: `submitSupporterEvent`, `runInBackground` from `@/services/opsRunner`; `RESEND_EVENTS` from `@/constants/resend`; `resolveNomineeIdentifier` from `@/services/nomineeProfileService`. In scope after insert: the inserted `topic` row (`id`, `type`, `podcast_id`, `speaker_x_handle`, `created_at`, `creator_id`), `userProfileId`, and a service-role client (`serviceClient`).

- [ ] **Step 1: Add the imports**

At the top of `pages/api/v2/topics/index.ts`:
```ts
import { submitSupporterEvent, runInBackground } from "@/services/opsRunner";
import { RESEND_EVENTS } from "@/constants/resend";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
```

- [ ] **Step 2: Fire after a successful insert**

After the topic is created (and the existing creator-profile fetch), before the success `return res.status(201)...`, add a best-effort fire. The event key is chosen by `topic.type`. Context is whatever resolves from `podcast_id` (podcast) + `speaker_x_handle` (guest); `nomination_id` is ignored (the client never sets it). Email is the creator's, read from `profiles`.
```ts
      const fireResend = async () => {
        const { data: creator } = await serviceClient
          .from("profiles")
          .select("email, first_name, last_name, username")
          .eq("id", topic.creator_id)
          .maybeSingle();
        if (!creator?.email) return; // no contact possible

        // Resolve whatever context exists (best-effort; both may be absent → globals only).
        const guestProfile = topic.speaker_x_handle
          ? await resolveNomineeIdentifier(topic.speaker_x_handle)
          : null;
        const pod = topic.podcast_id
          ? (await serviceClient.from("podcasts").select("name, slug").eq("id", topic.podcast_id).maybeSingle()).data
          : null;

        const guest = guestProfile?.slug
          ? {
              slug: guestProfile.slug,
              name:
                [guestProfile.first_name, guestProfile.last_name].filter(Boolean).join(" ").trim() ||
                guestProfile.x_handle ||
                guestProfile.slug,
            }
          : undefined;
        const podcast = pod?.slug && pod?.name ? { slug: pod.slug, name: pod.name } : undefined;

        const isQuestion = topic.type === "question";
        await submitSupporterEvent({
          eventKey: isQuestion ? RESEND_EVENTS.QUESTION_ASKED : RESEND_EVENTS.TOPIC_SUGGESTED,
          sourceId: `${isQuestion ? "question" : "topic"}:${topic.id}`,
          payload: {
            email: creator.email.toLowerCase(),
            userId: topic.creator_id,
            occurredAt: topic.created_at ?? new Date().toISOString(),
            ...(guest ? { guest } : {}),
            ...(podcast ? { podcast } : {}),
          },
        });
      };
      runInBackground(fireResend());
```
(`topic` here is the row returned by the insert `.select(...).single()`. If the variable is named differently in the route, use that name. If `serviceClient` isn't already in scope at this point, reuse the service-role client the route already created for the creator-profile fetch.)

- [ ] **Step 3: Checks**

Run: `npx tsc --noEmit` (repo root) → clean. (Annotate `const payload: SupporterPayload` from `@/constants/resend` if the inferred type is rejected — but with guest/podcast now optional it should infer fine.)
Run: `npx next lint` → no new errors. No `eslint-disable`.
(There is no unit-test harness for `POST /api/v2/topics` — verification is typecheck + lint + build + the testnet E2E, consistent with how the vote/comment wiring was verified.)

- [ ] **Step 4: Commit**

```bash
git add "pages/api/v2/topics/index.ts"
git commit -m "feat(resend): fire question.asked / topic.suggested from the topics route"
```

---

### Task 3: Docs + full green check (incl. build)

**Files:**
- Modify: `docs/archive/resend/architecture.md`
- Modify: `docs/runbooks/resend-maintainers.md` (if it carries per-event status)
- Modify: `docs/tech-debt.md` (tick the validate()-relaxation item)

- [ ] **Step 1: Architecture doc**

Mark `question.asked` + `topic.suggested` LIVE (brief): fired from the topics route by `topics.type`; **scope-aware** segments (guest+podcast / podcast-only / speaker-only / globals-only) since the payload's guest/podcast are now optional; sourceIds `question:<id>` / `topic:<id>`. Add a one-line note that `SupporterPayload.guest`/`.podcast` are now optional and the worker filters null dynamic segments + the route `validate()` accepts guest/podcast-less payloads. Bump the "N events declared, not live" count (now only `newsletter.subscribed` + `milestone.reached` remain). Match the doc's structure; don't flood.

- [ ] **Step 2: Maintainers runbook**

If `docs/runbooks/resend-maintainers.md` marks `question_asked_ack` / `topic_suggested_ack` as pending, flip to live. Else leave + say so.

- [ ] **Step 3: Tech-debt**

In `docs/tech-debt.md`, mark the "Newsletter sub-phase must relax the ops-runner route `validate()`" item as DONE (this PR relaxed it — `validate()` no longer requires guest/podcast; the payload type is optional), noting newsletter (the remaining guest/podcast-less event) now has the relaxed contract it needs.

- [ ] **Step 4: Full green check (authoritative)**

```bash
cd ops-runner && npm test && npm run typecheck
cd .. && npx tsc --noEmit
npm run build
```
Expected: worker green (`bootstrapResend` is registry-driven → now expects 6 event definitions); both typechecks clean; **`npm run build` exit 0, no "Failed to compile"**. No migration. If the build fails, STOP and report the exact error.

- [ ] **Step 5: Commit**

```bash
git add docs/archive/resend/architecture.md docs/runbooks/resend-maintainers.md docs/tech-debt.md
git commit -m "docs(resend): question.asked + topic.suggested live; validate() relaxed for optional context"
```

---

## Self-Review notes

- **Spec coverage:** §2 scope-aware rule → Task 1 (`scopedActionSegment` + null-safe factories + worker null-filter); optional payload → Task 1 (types + validate relaxation); §3 firing (event chosen by `topics.type`, `sourceId` `question:`/`topic:`) → Task 2; provisioning auto-covers both events (bootstrap iterates `EVENT_REGISTRY`); global segments already exist; `question_asked_ack` + `topic_suggested_ack` already in `BASE_AUTOMATIONS`.
- **Context resolution is clean:** the client only sends `podcast_id` + `speaker_x_handle`; `nomination_id` is always null (legacy), so no deprecated `podcast_nomination_votes` join. A topic with neither resolves to globals-only — correct per spec.
- **No regression to existing events:** vote/boost/comment/share always pass guest+podcast, so the now-`| null` factories still return their descriptor and the worker filter is a no-op for them.
- **Resolves tech-debt:** the route `validate()` relaxation (Task 1, Step 6) is the deferred item that newsletter also needs.
- **No migration, no new global segments** (All Question Askers / All Topic Suggesters / High Intent already exist). Dynamic + scoped segments are created lazily.
