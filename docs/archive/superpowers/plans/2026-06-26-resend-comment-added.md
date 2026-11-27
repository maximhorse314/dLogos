# Resend `comment.added` Event Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Wire the `comment.added` Resend event so that adding a comment to a nomination signature (on the vote-with-comment create path AND the comment-edit PUT path) syncs the supporter to Resend with the commenter segments.

**Architecture:** A comment in dLogos is the `comment` column on a `nomination_signatures` row — so it always has full nomination context (guest + podcast). Add one dynamic segment factory + one `EVENT_REGISTRY` entry, then fire `submitSupporterEvent(comment.added)` from the two server paths that write a non-empty comment. The Foundation enricher fills all 14 properties; this PR only adds segments + firing.

**Tech Stack:** TypeScript; `constants/resend/` shared registry; Next.js Pages-Router API routes; ops-runner consumes the event generically (no worker change needed).

Second of the Phase-4 per-event PRs (after Foundation). Spec: `docs/superpowers/specs/2026-06-25-resend-phase4-supporter-events-design.md` (§2 segment rule, §3 firing table).

## Global Constraints

- `constants/resend/` files import only sibling registry files / zod — never app/worker code, SDKs, or the `@/` alias.
- ops-runner is TDD; keep `cd ops-runner && npm test && npm run typecheck` green. Tests in `ops-runner/src/__tests__/`.
- Never inline a Resend event name / property key / segment name — import the constant (`RESEND_EVENTS`, `GLOBAL_SEGMENTS`, etc.).
- Resend sync is gated solely by `DEBUG_RESEND_SYNC` (worker env) — no per-event bypass. Nothing in this PR changes gating.
- `sourceId` is namespaced per event: comment uses `comment:<signatureId>` (vote already uses `voted:<id>` — they share the signature row, so the namespaces must differ).
- Comments always carry full nomination context (guest + podcast); no optional-payload / scope-aware handling is needed here (that's the question/topic PR).
- Branch: `feature/resend-comment-added` (already created off fresh `develop`). PR targets `develop`.

---

### Task 1: Registry — `campaignCommenters` segment + `comment.added` event entry

**Files:**
- Modify: `constants/resend/segments.ts` (add the `campaignCommenters` factory to `DYNAMIC_SEGMENTS`)
- Modify: `constants/resend/events.ts` (add the `comment.added` entry to `EVENT_REGISTRY`)
- Test: `ops-runner/src/__tests__/resendRegistry.test.ts`

**Interfaces:**
- Produces: `DYNAMIC_SEGMENTS.campaignCommenters(p)` → `{ key: \`campaign:${p.guest.slug}_${p.podcast.slug}:commenters\`, name: \`${p.guest.name} × ${p.podcast.name} — Commenters\` }`; and `EVENT_REGISTRY["comment.added"]` with globals `[ALL_COMMENTERS, HIGH_INTENT_SUPPORTERS]` + dynamics `["campaignCommenters","podcast","guest"]`.

- [ ] **Step 1: Write the failing test**

In `ops-runner/src/__tests__/resendRegistry.test.ts`, add a focused test (place it after the existing "every event references…" test). It asserts the new event is wired with the intended segments:
```ts
it("comment.added is wired with commenter + supporter segments", () => {
  const entry = EVENT_REGISTRY[RESEND_EVENTS.COMMENT_ADDED];
  expect(entry).toBeDefined();
  expect(entry.resendEvent).toBe(RESEND_EVENTS.COMMENT_ADDED);
  const globalKeys = entry.globalSegments.map((s) => s.key);
  expect(globalKeys).toEqual([GLOBAL_SEGMENTS.ALL_COMMENTERS.key, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS.key]);
  expect(entry.dynamicSegments).toEqual(["campaignCommenters", "podcast", "guest"]);
  // the campaignCommenters factory is deterministic and full-context
  const seg = DYNAMIC_SEGMENTS.campaignCommenters(SAMPLE);
  expect(seg.key).toBe("campaign:michael-saylor-ab12cd_joe-rogan-experience:commenters");
  expect(seg.name).toBe("Michael Saylor × Joe Rogan Experience — Commenters");
});
```
(The file already imports `EVENT_REGISTRY`, `RESEND_EVENTS`, `GLOBAL_SEGMENTS`, `DYNAMIC_SEGMENTS`, and defines `SAMPLE`. If `RESEND_EVENTS`/`GLOBAL_SEGMENTS` aren't imported, add them to the existing import from `../shared`.)

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd ops-runner && npx jest resendRegistry -t "comment.added is wired"`
Expected: FAIL — `EVENT_REGISTRY["comment.added"]` is undefined and `DYNAMIC_SEGMENTS.campaignCommenters` does not exist.

- [ ] **Step 3: Add the `campaignCommenters` factory**

In `constants/resend/segments.ts`, inside `DYNAMIC_SEGMENTS`, add after `campaignVoters`:
```ts
  campaignCommenters: (p: SupporterPayload): SegmentDescriptor => ({
    key: `campaign:${p.guest.slug}_${p.podcast.slug}:commenters`,
    name: `${p.guest.name} × ${p.podcast.name} — Commenters`,
  }),
```

- [ ] **Step 4: Add the `comment.added` registry entry**

In `constants/resend/events.ts`, add to `EVENT_REGISTRY` (after the `CAMPAIGN_VOTED` entry):
```ts
  [RESEND_EVENTS.COMMENT_ADDED]: {
    resendEvent: RESEND_EVENTS.COMMENT_ADDED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_COMMENTERS, GLOBAL_SEGMENTS.HIGH_INTENT_SUPPORTERS],
    dynamicSegments: ["campaignCommenters", "podcast", "guest"],
  },
```

- [ ] **Step 5: Run the registry tests to verify they pass**

Run: `cd ops-runner && npx jest resendRegistry`
Expected: PASS (the new test plus the existing generic validation, which now also exercises `comment.added`).

- [ ] **Step 6: Typecheck + commit**

Run: `cd ops-runner && npm run typecheck` (Expected: clean).
```bash
git add constants/resend/segments.ts constants/resend/events.ts ops-runner/src/__tests__/resendRegistry.test.ts
git commit -m "feat(resend): register comment.added event + campaignCommenters segment"
```

---

### Task 2: Fire `comment.added` on the vote-with-comment create path

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts` (the `fireResend` block, currently lines ~540-576)

**Interfaces:**
- Consumes: `submitSupporterEvent`, `runInBackground` (already imported), `RESEND_EVENTS` (already imported). All payload vars (`email`, `first_name`, `last_name`, `is_public`, `finalDisplayName`, `signerId`, `comment`, `nomineeProfileForPost`, `podcastId`) are already in scope at this point.

- [ ] **Step 1: Restructure the `fireResend` block to also fire `comment.added`**

Replace the existing block (the `if (signature.is_new) { … runInBackground(fireResend()); }` at lines ~540-576) with this — it fires when the signature is new OR a non-empty comment was provided, DRYs the payload + the single podcast fetch, and fires `campaign.voted` only on a new signature and `comment.added` only when a comment is present:
```ts
      const hasComment = !!(comment && comment.trim());
      if (signature.is_new || hasComment) {
        const guestName =
          [nomineeProfileForPost.first_name, nomineeProfileForPost.last_name]
            .filter(Boolean)
            .join(" ")
            .trim() ||
          nomineeProfileForPost.x_handle ||
          nomineeProfileForPost.slug;
        const occurredAt = new Date().toISOString();

        const fireResend = async () => {
          const serviceClient = createBackendServiceRoleClient();
          const { data: pod } = await serviceClient
            .from("podcasts")
            .select("name, slug")
            .eq("id", podcastId)
            .maybeSingle();
          if (!pod?.slug || !pod?.name) return;

          const payload = {
            email: email.toLowerCase(),
            firstName: first_name,
            lastName: last_name || undefined,
            displayName: is_public ? finalDisplayName : undefined,
            userId: signerId,
            occurredAt,
            guest: { slug: nomineeProfileForPost.slug, name: guestName },
            podcast: { slug: pod.slug, name: pod.name },
          };

          if (signature.is_new) {
            await submitSupporterEvent({
              eventKey: RESEND_EVENTS.CAMPAIGN_VOTED,
              sourceId: `voted:${signature.id}`,
              payload,
            });
          }
          if (hasComment) {
            await submitSupporterEvent({
              eventKey: RESEND_EVENTS.COMMENT_ADDED,
              sourceId: `comment:${signature.id}`,
              payload,
            });
          }
        };

        runInBackground(fireResend());
      }
```

- [ ] **Step 2: Typecheck the Next app**

Run: `npx tsc --noEmit` (repo root; may take a minute).
Expected: PASS, no new errors. (If `payload`'s inferred type is rejected by `submitSupporterEvent`'s param type, give `payload` the `SupporterPayload` type via `import type { SupporterPayload } from "@/constants/resend"` and annotate `const payload: SupporterPayload = …`.)

- [ ] **Step 3: Commit**

```bash
git add "pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts"
git commit -m "feat(resend): fire comment.added when a signature is created with a comment"
```

---

### Task 3: Fire `comment.added` on the comment-edit PUT path

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/comment.ts`

**Interfaces:**
- Consumes: `submitSupporterEvent`, `runInBackground` from `@/services/opsRunner`; `RESEND_EVENTS` from `@/constants/resend`; `createBackendServiceRoleClient` (already imported). `nomineeProfileForPut` (guest profile), `podcastId`, `signatureId` already in scope.

- [ ] **Step 1: Verify the columns/shape you'll read**

The PUT handler's signature `select` (line ~125-131) currently fetches `id, podcast_id, nominee_profile_id`. You need the commenter's email to key the Resend contact. Confirm `nomination_signatures` has an `email` column (it does — the create path writes it) and check whether `signer_id`, `first_name`, `last_name`, `display_name`, `is_public` exist on the row:
```bash
grep -rnE "create table (public\.)?nomination_signatures|add column" supabase/migrations | grep -iE "nomination_signatures|email|signer_id|first_name|last_name|display_name|is_public" | head
```
Also confirm `resolveNomineeIdentifier` returns `slug`, `first_name`, `last_name`, `x_handle` (the POST route uses `nomineeProfileForPost.slug/.first_name/.last_name/.x_handle`, so it does). Select the available identity columns; `email` is required, the rest are best-effort (the enricher backfills identity from the DB).

- [ ] **Step 2: Add the imports**

At the top of the file, add:
```ts
import { submitSupporterEvent, runInBackground } from "@/services/opsRunner";
import { RESEND_EVENTS } from "@/constants/resend";
```

- [ ] **Step 3: Select the email (+ identity) on the PUT signature lookup**

In the PUT branch, the signature is already verified at line ~125-131 with `.select("id, podcast_id, nominee_profile_id")`. Extend that select to include the commenter identity:
```ts
    .select("id, podcast_id, nominee_profile_id, email, signer_id, first_name, last_name, display_name, is_public")
```
(Drop any field from this list that Step 1 showed does not exist on the table.)

- [ ] **Step 4: Fire `comment.added` after a successful non-empty update**

After the successful update (right before `return res.status(200).json(successResponse({ message: "Comment updated successfully" }))` at line ~165), add a best-effort fire. Only fire when the comment is non-empty (an empty comment clears it — not a `comment.added`), and only when an email is resolvable:
```ts
      const trimmed = comment.trim();
      if (trimmed && signature.email) {
        const guestName =
          [nomineeProfileForPut.first_name, nomineeProfileForPut.last_name]
            .filter(Boolean)
            .join(" ")
            .trim() ||
          nomineeProfileForPut.x_handle ||
          nomineeProfileForPut.slug;
        const occurredAt = new Date().toISOString();

        const fireResend = async () => {
          const svc = createBackendServiceRoleClient();
          const { data: pod } = await svc
            .from("podcasts")
            .select("name, slug")
            .eq("id", podcastId)
            .maybeSingle();
          if (!pod?.slug || !pod?.name) return;

          await submitSupporterEvent({
            eventKey: RESEND_EVENTS.COMMENT_ADDED,
            sourceId: `comment:${signatureId}`,
            payload: {
              email: signature.email.toLowerCase(),
              firstName: signature.first_name ?? undefined,
              lastName: signature.last_name ?? undefined,
              displayName: signature.is_public ? (signature.display_name ?? undefined) : undefined,
              userId: signature.signer_id ?? null,
              occurredAt,
              guest: { slug: nomineeProfileForPut.slug, name: guestName },
              podcast: { slug: pod.slug, name: pod.name },
            },
          });
        };

        runInBackground(fireResend());
      }
```
(If Step 1 dropped any of `first_name`/`last_name`/`display_name`/`is_public`/`signer_id` from the select, drop the corresponding payload line — `email` is the only required field; the enricher fills the rest.)

- [ ] **Step 5: Typecheck the Next app**

Run: `npx tsc --noEmit` (repo root).
Expected: PASS, no new errors.

- [ ] **Step 6: Commit**

```bash
git add "pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/comment.ts"
git commit -m "feat(resend): fire comment.added when a signature comment is edited"
```

---

### Task 4: Docs + full green check

**Files:**
- Modify: `docs/archive/resend/architecture.md`
- Modify: `docs/runbooks/resend-maintainers.md` (only if it lists per-event live/pending status)

- [ ] **Step 1: Update the architecture doc**

In `docs/archive/resend/architecture.md`, update the per-event status: `comment.added` is now LIVE (fires from the signature create-with-comment path and the comment-edit PUT; segments All Commenters + High Intent + `{Guest} × {Podcast} — Commenters` + Guest/Podcast Supporters; `sourceId` `comment:<sigId>`). Keep it to one or two lines — do not flood. If the doc has a per-event table, flip `comment.added` from declared→live; otherwise add a short bullet under the per-event section.

- [ ] **Step 2: Maintainers runbook (if applicable)**

Read `docs/runbooks/resend-maintainers.md`. If it marks `comment_added_ack` as not-yet-live, update it to live (the automation/template is still marketing-owned; this PR makes the triggering event fire). If it carries no per-event live/pending status, leave it unchanged.

- [ ] **Step 3: Full green check**

Run and confirm all pass:
```bash
cd ops-runner && npm test && npm run typecheck
cd .. && npx tsc --noEmit
```
Expected: worker suite green (the `bootstrapResend` event-count assertion is registry-driven, so it now expects 2 event definitions automatically); both typechecks clean. (No migration in this PR — nothing to check-order.)

- [ ] **Step 4: Commit**

```bash
git add docs/archive/resend/architecture.md docs/runbooks/resend-maintainers.md
git commit -m "docs(resend): comment.added is live (create-with-comment + edit paths)"
```

---

## Self-Review notes

- **Spec coverage:** §2 segment rule (full nomination context, All Commenters + High Intent + campaignCommenters + guest + podcast) → Task 1; §3 firing from both the signature create-with-comment path and the PUT edit path with `sourceId` `comment:<sigId>` → Tasks 2-3; provisioning auto-covers the new event (bootstrap iterates `EVENT_REGISTRY`) and the global segments already exist; `comment_added_ack` already declared in `BASE_AUTOMATIONS`.
- **No worker change:** `recordSupporterEvent` is generic over `eventKey`; the enricher fills properties. Only registry + API wiring change.
- **No migration:** the `campaignCommenters` dynamic segment is created lazily at first contact write (cache-first), like every other dynamic segment.
- **Type consistency:** both call sites build the same `SupporterPayload` shape the Foundation defined (`email`, optional names/displayName/userId, `occurredAt`, `guest{slug,name}`, `podcast{slug,name}`).
- **Out of scope:** anonymous comments can't happen (a comment lives on a signature, which always has an email); empty-comment clears (PUT) and comment deletes (DELETE) correctly do not fire.
