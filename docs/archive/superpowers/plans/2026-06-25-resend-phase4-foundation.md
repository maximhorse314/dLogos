# Resend Phase 4 — Foundation (Universal Contact Enrichment) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every Resend contact write fills all 14 contact properties from a single DB-derived enrichment, and `campaign.voted` is retrofitted onto it — closing the "half-empty properties" gap before any new event is wired.

**Architecture:** A `service_role`-only Supabase RPC returns a contact's full snapshot (identity + six counts + first/last-campaign fields) in one round-trip. An ops-runner helper maps it to the Resend property map and derives `supporter_type` in TS. `recordSupporterEvent` calls the helper for every event; the registry's per-event `properties` function is deleted. A `alwaysOn` registry flag (honored at both gate checks) is added so a later newsletter event can sync while the gate is off.

**Tech Stack:** TypeScript, ops-runner (CommonJS + tsx + Jest), Supabase/Postgres (SQL migration), Next.js Pages Router (the vote call site).

This is the first of six Phase-4 plans (Foundation, then one per event). Design: `docs/superpowers/specs/2026-06-25-resend-phase4-supporter-events-design.md`.

## Global Constraints

- Shared contract files under `constants/resend/` import **only** `zod`/nothing — never app/worker code, SDKs, or the `@/` alias. The worker reaches them via `ops-runner/src/shared.ts`.
- ops-runner is TDD: keep `npm test` + `npm run typecheck` green before every commit. Tests live in `ops-runner/src/__tests__/`.
- New migrations must pass `MIGRATION_BASE=dLogos npm run migrations:check-order` (timestamp later than `main`/`develop` heads). New worker-only DB objects are `service_role`-only.
- Never write a Resend event name / property key / segment name as an inline literal — import the constant.
- Branch: `feature/resend-phase4-supporter-events` (already created off fresh `develop`). Commit frequently; PR targets `develop`.
- `supporter_type` values are exactly: `voter`, `booster`, `sharer`, `commenter`, `question_asker`, `topic_suggester`, `newsletter_subscriber`, `high_intent_supporter`.

---

### Task 1: Supabase RPC `build_supporter_resend_contact_properties`

**Files:**
- Create: `supabase/migrations/<timestamp>_build_supporter_resend_contact_properties.sql` (timestamp from Step 1)

**Interfaces:**
- Produces: a Postgres function `build_supporter_resend_contact_properties(p_email text, p_profile_id uuid)` returning one row with columns: `first_name text, last_name text, display_name text, user_id text, total_votes int, total_boosts int, total_comments int, total_shares int, total_questions int, total_topics_suggested int, first_campaign_supported text, last_campaign_supported text, last_guest_supported text, last_podcast_supported text, last_activity_at text`.

- [ ] **Step 1: Pick a migration timestamp later than both branch heads**

Run:
```bash
ls supabase/migrations | tail -5
```
Choose a UTC timestamp `YYYYMMDDHHMMSS` greater than the latest filename's prefix (and later than `develop`/`main` heads). Use it for the filename below.

- [ ] **Step 2: Verify the column names the SQL depends on actually exist**

The SQL below references these columns. Confirm each against the schema before writing (grep the migrations):
```bash
grep -rnE "create table (public\.)?nomination_signatures|signer_id|nominee_profile_id" supabase/migrations | head
grep -rnE "create table (public\.)?nomination_boosts|paid_at|profile_id|status" supabase/migrations | head
grep -rnE "create table (public\.)?nomination_shares|sharer_id|sharer_email|x_handle" supabase/migrations | head
grep -rnE "create table (public\.)?topics|creator_id|\btype\b" supabase/migrations | head
```
Expected: `nomination_signatures(signer_id, email, comment, nominee_profile_id, podcast_id, created_at)`, `nomination_boosts(profile_id, email, status, paid_at, nominee_profile_id, podcast_id)`, `nomination_shares(sharer_id, sharer_email, x_handle, podcast_id, created_at)`, `topics(creator_id, type)`, `profiles(id, first_name, last_name, username, email, x_handle, slug)`. If a name differs, adjust the SQL in Step 3 to match.

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/<timestamp>_build_supporter_resend_contact_properties.sql`:
```sql
-- Universal Resend contact enrichment: one round-trip snapshot for an email/profile.
-- service_role only (called by the ops-runner worker). Read-only / STABLE.
create or replace function public.build_supporter_resend_contact_properties(
  p_email text,
  p_profile_id uuid
)
returns table (
  first_name text,
  last_name text,
  display_name text,
  user_id text,
  total_votes int,
  total_boosts int,
  total_comments int,
  total_shares int,
  total_questions int,
  total_topics_suggested int,
  first_campaign_supported text,
  last_campaign_supported text,
  last_guest_supported text,
  last_podcast_supported text,
  last_activity_at text
)
language sql
stable
security definer
set search_path = public
as $$
  with prof as (
    select p.id, p.first_name, p.last_name, p.username
    from profiles p
    where (p_profile_id is not null and p.id = p_profile_id)
       or (p_email is not null and lower(p.email) = lower(p_email))
    order by (p.id = p_profile_id) desc
    limit 1
  ),
  guest_label as (
    -- reusable expression: a guest profile's display name
    select 1
  ),
  acts as (
    select ns.created_at as at,
           coalesce(nullif(trim(concat_ws(' ', gp.first_name, gp.last_name)), ''), gp.x_handle, gp.slug) as guest_name,
           pod.name as podcast_name
    from nomination_signatures ns
    join profiles gp on gp.id = ns.nominee_profile_id
    join podcasts pod on pod.id = ns.podcast_id
    where ns.signer_id = (select id from prof) or lower(ns.email) = lower(p_email)
    union all
    select nb.paid_at,
           coalesce(nullif(trim(concat_ws(' ', gp.first_name, gp.last_name)), ''), gp.x_handle, gp.slug),
           pod.name
    from nomination_boosts nb
    join profiles gp on gp.id = nb.nominee_profile_id
    join podcasts pod on pod.id = nb.podcast_id
    where nb.status = 'paid' and (nb.profile_id = (select id from prof) or lower(nb.email) = lower(p_email))
    union all
    select s.created_at,
           coalesce(nullif(trim(concat_ws(' ', gp.first_name, gp.last_name)), ''), gp.x_handle, gp.slug),
           pod.name
    from nomination_shares s
    join profiles gp on gp.x_handle = s.x_handle
    join podcasts pod on pod.id = s.podcast_id
    where s.sharer_id = (select id from prof) or lower(s.sharer_email) = lower(p_email)
  )
  select
    (select first_name from prof),
    (select last_name from prof),
    (select username from prof),
    (select id::text from prof),
    (select count(*)::int from nomination_signatures ns
       where ns.signer_id = (select id from prof) or lower(ns.email) = lower(p_email)),
    (select count(*)::int from nomination_boosts nb
       where nb.status = 'paid' and (nb.profile_id = (select id from prof) or lower(nb.email) = lower(p_email))),
    (select count(*)::int from nomination_signatures ns
       where (ns.signer_id = (select id from prof) or lower(ns.email) = lower(p_email))
         and coalesce(trim(ns.comment), '') <> ''),
    (select count(*)::int from nomination_shares s
       where s.sharer_id = (select id from prof) or lower(s.sharer_email) = lower(p_email)),
    (select count(*)::int from topics t where t.creator_id = (select id from prof) and t.type = 'question'),
    (select count(*)::int from topics t where t.creator_id = (select id from prof) and t.type = 'statement'),
    (select a.guest_name || ' on ' || a.podcast_name from acts a order by a.at asc  nulls last limit 1),
    (select a.guest_name || ' on ' || a.podcast_name from acts a order by a.at desc nulls last limit 1),
    (select a.guest_name   from acts a order by a.at desc nulls last limit 1),
    (select a.podcast_name from acts a order by a.at desc nulls last limit 1),
    (select to_char(a.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') from acts a order by a.at desc nulls last limit 1);
$$;

revoke all on function public.build_supporter_resend_contact_properties(text, uuid) from public, anon, authenticated;
grant execute on function public.build_supporter_resend_contact_properties(text, uuid) to service_role;
```
(Delete the no-op `guest_label` CTE if your linter flags it — it's only there as a placeholder; the real logic is inline in `acts`.)

- [ ] **Step 4: Verify migration ordering**

Run: `MIGRATION_BASE=dLogos npm run migrations:check-order`
Expected: PASS (the new file is the latest).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/<timestamp>_build_supporter_resend_contact_properties.sql
git commit -m "feat(resend): add build_supporter_resend_contact_properties RPC (service_role)"
```

> SQL behavior is integration-tested via the testnet E2E (a Jest unit can't run Postgres). The helper in Task 3 is unit-tested against a faked RPC row.

---

### Task 2: `deriveSupporterType` (pure precedence function)

**Files:**
- Create: `constants/resend/supporterType.ts`
- Modify: `constants/resend/index.ts` (add `export * from "./supporterType";`)
- Test: `ops-runner/src/__tests__/supporterType.test.ts`

**Interfaces:**
- Produces: `SUPPORTER_TYPES` (const map of the 8 values) and `deriveSupporterType(counts: SupporterCounts): string`, where `SupporterCounts = { totalVotes: number; totalBoosts: number; totalComments: number; totalQuestions: number; totalTopics: number; totalShares: number }`.

- [ ] **Step 1: Write the failing test**

Create `ops-runner/src/__tests__/supporterType.test.ts`:
```ts
import { deriveSupporterType, SUPPORTER_TYPES } from "../shared";

const zero = { totalVotes: 0, totalBoosts: 0, totalComments: 0, totalQuestions: 0, totalTopics: 0, totalShares: 0 };

it("newsletter_subscriber when no actions", () => {
  expect(deriveSupporterType(zero)).toBe(SUPPORTER_TYPES.NEWSLETTER_SUBSCRIBER);
});
it("voter when only votes", () => {
  expect(deriveSupporterType({ ...zero, totalVotes: 3 })).toBe(SUPPORTER_TYPES.VOTER);
});
it("booster when only boosts", () => {
  expect(deriveSupporterType({ ...zero, totalBoosts: 1 })).toBe(SUPPORTER_TYPES.BOOSTER);
});
it("single non-vote actions map to their type", () => {
  expect(deriveSupporterType({ ...zero, totalQuestions: 1 })).toBe(SUPPORTER_TYPES.QUESTION_ASKER);
  expect(deriveSupporterType({ ...zero, totalTopics: 1 })).toBe(SUPPORTER_TYPES.TOPIC_SUGGESTER);
  expect(deriveSupporterType({ ...zero, totalComments: 1 })).toBe(SUPPORTER_TYPES.COMMENTER);
  expect(deriveSupporterType({ ...zero, totalShares: 1 })).toBe(SUPPORTER_TYPES.SHARER);
});
it("high_intent_supporter when 2+ distinct action types", () => {
  expect(deriveSupporterType({ ...zero, totalVotes: 1, totalComments: 1 })).toBe(SUPPORTER_TYPES.HIGH_INTENT_SUPPORTER);
});
it("booster beats other single types but not high-intent", () => {
  expect(deriveSupporterType({ ...zero, totalBoosts: 1, totalVotes: 2 })).toBe(SUPPORTER_TYPES.HIGH_INTENT_SUPPORTER);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest supporterType -t "newsletter"`
Expected: FAIL — `deriveSupporterType` / `SUPPORTER_TYPES` not exported.

- [ ] **Step 3: Write the implementation**

Create `constants/resend/supporterType.ts`:
```ts
/** Canonical supporter_type values — import these, never inline. */
export const SUPPORTER_TYPES = {
  VOTER: "voter",
  BOOSTER: "booster",
  SHARER: "sharer",
  COMMENTER: "commenter",
  QUESTION_ASKER: "question_asker",
  TOPIC_SUGGESTER: "topic_suggester",
  NEWSLETTER_SUBSCRIBER: "newsletter_subscriber",
  HIGH_INTENT_SUPPORTER: "high_intent_supporter",
} as const;

export interface SupporterCounts {
  totalVotes: number;
  totalBoosts: number;
  totalComments: number;
  totalQuestions: number;
  totalTopics: number;
  totalShares: number;
}

/** Highest-ranked action performed. Monotonic: counts only grow, so a later
 *  low-tier action can never downgrade a richer supporter. */
export function deriveSupporterType(c: SupporterCounts): string {
  const distinct =
    (c.totalVotes > 0 ? 1 : 0) +
    (c.totalBoosts > 0 ? 1 : 0) +
    (c.totalComments > 0 ? 1 : 0) +
    (c.totalQuestions > 0 ? 1 : 0) +
    (c.totalTopics > 0 ? 1 : 0) +
    (c.totalShares > 0 ? 1 : 0);
  if (distinct >= 2) return SUPPORTER_TYPES.HIGH_INTENT_SUPPORTER;
  if (c.totalBoosts > 0) return SUPPORTER_TYPES.BOOSTER;
  if (c.totalQuestions > 0) return SUPPORTER_TYPES.QUESTION_ASKER;
  if (c.totalTopics > 0) return SUPPORTER_TYPES.TOPIC_SUGGESTER;
  if (c.totalComments > 0) return SUPPORTER_TYPES.COMMENTER;
  if (c.totalShares > 0) return SUPPORTER_TYPES.SHARER;
  if (c.totalVotes > 0) return SUPPORTER_TYPES.VOTER;
  return SUPPORTER_TYPES.NEWSLETTER_SUBSCRIBER;
}
```
Add to `constants/resend/index.ts` after the existing exports:
```ts
export * from "./supporterType";
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest supporterType`
Expected: PASS (all cases).

- [ ] **Step 5: Commit**

```bash
git add constants/resend/supporterType.ts constants/resend/index.ts ops-runner/src/__tests__/supporterType.test.ts
git commit -m "feat(resend): add deriveSupporterType precedence + SUPPORTER_TYPES"
```

---

### Task 3: `buildSupporterResendContactProperties` enricher helper

**Files:**
- Create: `ops-runner/src/services/resend/enrich.ts`
- Test: `ops-runner/src/__tests__/resendEnrich.test.ts`

**Interfaces:**
- Consumes: `deriveSupporterType`, `SUPPORTER_TYPES`, `PROP` (from `../../shared`); `ResendDeps` (`{ resend, supabase, enabled }`).
- Produces: `buildSupporterResendContactProperties(input: { email: string; profileId?: string | null }, deps: ResendDeps): Promise<SupporterContactProfile>` where `SupporterContactProfile = { firstName?: string; lastName?: string; properties: Record<string, string | number> }`. The `properties` map is keyed by `PROP.*` and includes every catalog property.

- [ ] **Step 1: Write the failing test**

Create `ops-runner/src/__tests__/resendEnrich.test.ts`:
```ts
import { buildSupporterResendContactProperties } from "../services/resend/enrich";
import { PROP, SUPPORTER_TYPES } from "../shared";

function depsWithRow(row: any) {
  const supabase: any = { rpc: async (_fn: string, _args: any) => ({ data: [row], error: null }) };
  return { resend: {} as any, supabase, enabled: true };
}

it("maps the RPC row to the full property set and derives supporter_type", async () => {
  const row = {
    first_name: "Mike", last_name: "Saylor", display_name: "mikes", user_id: "u1",
    total_votes: 2, total_boosts: 0, total_comments: 1, total_shares: 0, total_questions: 0, total_topics_suggested: 0,
    first_campaign_supported: "Michael Saylor on JRE", last_campaign_supported: "Michael Saylor on JRE",
    last_guest_supported: "Michael Saylor", last_podcast_supported: "JRE", last_activity_at: "2026-06-25T00:00:00.000Z",
  };
  const out = await buildSupporterResendContactProperties({ email: "a@b.com", profileId: "u1" }, depsWithRow(row));
  expect(out.firstName).toBe("Mike");
  expect(out.lastName).toBe("Saylor");
  expect(out.properties[PROP.SUPPORTER_TYPE]).toBe(SUPPORTER_TYPES.HIGH_INTENT_SUPPORTER); // votes + comments
  expect(out.properties[PROP.TOTAL_VOTES]).toBe(2);
  expect(out.properties[PROP.LAST_PODCAST_SUPPORTED]).toBe("JRE");
  expect(out.properties[PROP.USER_ID]).toBe("u1");
});

it("falls back to empty/zero values when the RPC returns no row (pure subscriber)", async () => {
  const out = await buildSupporterResendContactProperties({ email: "new@b.com", profileId: null }, depsWithRow(undefined));
  expect(out.properties[PROP.SUPPORTER_TYPE]).toBe(SUPPORTER_TYPES.NEWSLETTER_SUBSCRIBER);
  expect(out.properties[PROP.TOTAL_VOTES]).toBe(0);
  expect(out.properties[PROP.FIRST_CAMPAIGN_SUPPORTED]).toBe("");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest resendEnrich`
Expected: FAIL — module `enrich` not found.

- [ ] **Step 3: Write the implementation**

Create `ops-runner/src/services/resend/enrich.ts`:
```ts
import { PROP, deriveSupporterType } from "../../shared";
import type { ResendDeps } from "./types";

export interface SupporterContactProfile {
  firstName?: string;
  lastName?: string;
  properties: Record<string, string | number>;
}

const s = (v: unknown): string => (v == null ? "" : String(v));
const n = (v: unknown): number => (typeof v === "number" ? v : Number(v) || 0);

/** One DB round-trip → the full Resend property snapshot for a contact. Used by
 *  EVERY event so each contact carries all properties, regardless of trigger. */
export async function buildSupporterResendContactProperties(
  input: { email: string; profileId?: string | null },
  deps: ResendDeps
): Promise<SupporterContactProfile> {
  const { data } = await deps.supabase.rpc("build_supporter_resend_contact_properties", {
    p_email: input.email,
    p_profile_id: input.profileId ?? null,
  });
  const row = (Array.isArray(data) ? data[0] : data) ?? {};

  const counts = {
    totalVotes: n(row.total_votes),
    totalBoosts: n(row.total_boosts),
    totalComments: n(row.total_comments),
    totalQuestions: n(row.total_questions),
    totalTopics: n(row.total_topics_suggested),
    totalShares: n(row.total_shares),
  };

  return {
    firstName: row.first_name ?? undefined,
    lastName: row.last_name ?? undefined,
    properties: {
      [PROP.DISPLAY_NAME]: s(row.display_name),
      [PROP.USER_ID]: s(row.user_id),
      [PROP.SUPPORTER_TYPE]: deriveSupporterType(counts),
      [PROP.FIRST_CAMPAIGN_SUPPORTED]: s(row.first_campaign_supported),
      [PROP.LAST_CAMPAIGN_SUPPORTED]: s(row.last_campaign_supported),
      [PROP.LAST_GUEST_SUPPORTED]: s(row.last_guest_supported),
      [PROP.LAST_PODCAST_SUPPORTED]: s(row.last_podcast_supported),
      [PROP.LAST_ACTIVITY_AT]: s(row.last_activity_at),
      [PROP.TOTAL_VOTES]: counts.totalVotes,
      [PROP.TOTAL_BOOSTS]: counts.totalBoosts,
      [PROP.TOTAL_SHARES]: counts.totalShares,
      [PROP.TOTAL_COMMENTS]: counts.totalComments,
      [PROP.TOTAL_QUESTIONS]: counts.totalQuestions,
      [PROP.TOTAL_TOPICS_SUGGESTED]: counts.totalTopics,
    },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest resendEnrich`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/services/resend/enrich.ts ops-runner/src/__tests__/resendEnrich.test.ts
git commit -m "feat(resend): add buildSupporterResendContactProperties enricher"
```

---

### Task 4: Widen contact-property value type + collapse create/update to one map

**Files:**
- Modify: `ops-runner/src/services/resend/contacts.ts`
- Test: `ops-runner/src/__tests__/resendContacts.test.ts` (read first; adapt to the new single `properties` field)

**Interfaces:**
- Produces: `UpsertContactInput = { email; firstName?; lastName?; properties: Record<string, string | number>; segmentIds: string[] }` (the `createProperties`/`updateProperties` split is removed — the enricher already produces the canonical full set, incl. a DB-stable `first_campaign_supported`).

- [ ] **Step 1: Read the existing contacts test and update it for the single `properties` field**

Run: `sed -n '1,80p' ops-runner/src/__tests__/resendContacts.test.ts`
Replace every `createProperties`/`updateProperties` in the test with a single `properties` field, and assert the raw `/contacts` POST sends `properties` and that the update fallback sends the same `properties`. Keep the existing "already exists → update + addToSegments" case.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd ops-runner && npx jest resendContacts`
Expected: FAIL — `UpsertContactInput` still requires `createProperties`/`updateProperties`.

- [ ] **Step 3: Update `contacts.ts`**

Replace the interface + body of `ops-runner/src/services/resend/contacts.ts`:
```ts
import type { ResendDeps } from "./types";
import { callResend } from "./callResend";
import { isResendAlreadyExists } from "./errors";
import { addToSegments } from "./segments";

export interface UpsertContactInput {
  email: string;
  firstName?: string;
  lastName?: string;
  /** The full enriched property map (string | number). Written identically on
   *  create and update — first_campaign_supported is DB-derived and stable. */
  properties: Record<string, string | number>;
  segmentIds: string[];
}

export async function upsertContact(deps: ResendDeps, input: UpsertContactInput): Promise<void> {
  const { resend } = deps;
  const { error } = await callResend(() =>
    resend.post("/contacts", {
      email: input.email,
      first_name: input.firstName,
      last_name: input.lastName,
      unsubscribed: false,
      properties: input.properties,
      segments: input.segmentIds.map((id) => ({ id })),
    })
  );
  if (!error) return;

  if (isResendAlreadyExists(error)) {
    await callResend(() =>
      resend.contacts.update({
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
        properties: input.properties,
      })
    );
    await addToSegments(input.email, input.segmentIds, deps);
    return;
  }
  throw new Error(`[resend] contact create failed: ${(error as { message?: string }).message}`);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd ops-runner && npx jest resendContacts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/services/resend/contacts.ts ops-runner/src/__tests__/resendContacts.test.ts
git commit -m "refactor(resend): single enriched properties map on contact upsert"
```

---

### Task 5: Drop per-event `properties`, add `alwaysOn`, wire enricher into `recordSupporterEvent`

**Files:**
- Modify: `constants/resend/events.ts` (drop `properties` from `EventEffect`; add optional `alwaysOn`; update the vote entry)
- Modify: `constants/resend/properties.ts` (remove dead `PHASE1_KEYS` + `PHASE1_PROPERTY_DEFS`)
- Modify: `ops-runner/src/services/resend/index.ts` (call the enricher; gate honors `alwaysOn`)
- Test: `ops-runner/src/__tests__/recordSupporterEvent.test.ts`, `ops-runner/src/__tests__/resendRegistry.test.ts`

**Interfaces:**
- Consumes: `buildSupporterResendContactProperties` (Task 3), `UpsertContactInput.properties` (Task 4).
- Produces: `EventEffect = { resendEvent: string; globalSegments: SegmentDescriptor[]; dynamicSegments: DynamicSegmentKind[]; alwaysOn?: boolean }`.

- [ ] **Step 1: Confirm `PHASE1_PROPERTY_DEFS` has no remaining importers**

Run: `grep -rn "PHASE1_PROPERTY_DEFS\|PHASE1_KEYS" --include=*.ts . | grep -v __tests__`
Expected: no non-test hits (property-ensure was deleted in Phase 2). If any appear, stop and handle them.

- [ ] **Step 2: Update the registry test (failing first)**

In `ops-runner/src/__tests__/resendRegistry.test.ts`:
- Remove the `PHASE1_PROPERTY_DEFS` import and its `it("PHASE1_PROPERTY_DEFS …")` block.
- In `it("every event references only valid events, segments + property keys")`, delete the line `for (const key of Object.keys(entry.properties(SAMPLE))) ...` (the `properties` fn no longer exists).
- Add an assertion that the vote entry has no `properties` field:
```ts
it("EventEffect entries carry no per-event properties fn", () => {
  for (const entry of Object.values(EVENT_REGISTRY)) {
    expect((entry as any).properties).toBeUndefined();
  }
});
```

- [ ] **Step 3: Update the recordSupporterEvent test (failing first)**

In `ops-runner/src/__tests__/recordSupporterEvent.test.ts`, extend `makeDeps` so `supabase.rpc` returns an enriched row, and assert the posted contact carries the enriched props:
```ts
const supabase: any = {
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { resend_segment_id: "seg" } }) }) }), upsert: async () => ({ error: null }) }),
  rpc: async () => ({ data: [{ first_name: "V", last_name: "B", display_name: "vb", user_id: "u1", total_votes: 1, total_boosts: 0, total_comments: 0, total_shares: 0, total_questions: 0, total_topics_suggested: 0, first_campaign_supported: "Guest A on Pod B", last_campaign_supported: "Guest A on Pod B", last_guest_supported: "Guest A", last_podcast_supported: "Pod B", last_activity_at: "2026-06-25T00:00:00.000Z" }], error: null }),
};
```
Add to the "writes the contact once" test:
```ts
expect(posts[0].properties.supporter_type).toBe("voter");
expect(posts[0].properties.total_votes).toBe(1);
```

- [ ] **Step 4: Run tests to verify they fail**

Run: `cd ops-runner && npx jest resendRegistry recordSupporterEvent`
Expected: FAIL (types/behaviour not yet changed).

- [ ] **Step 5: Update `constants/resend/events.ts`**

```ts
export interface EventEffect {
  resendEvent: string;
  globalSegments: SegmentDescriptor[];
  dynamicSegments: DynamicSegmentKind[];
  /** When true, this event syncs even with DEBUG_RESEND_SYNC off (newsletter). */
  alwaysOn?: boolean;
}

/** Phase 4 wires user-action events. Properties come from the universal enricher,
 *  not per-event functions. */
export const EVENT_REGISTRY: Record<string, EventEffect> = {
  [RESEND_EVENTS.CAMPAIGN_VOTED]: {
    resendEvent: RESEND_EVENTS.CAMPAIGN_VOTED,
    globalSegments: [GLOBAL_SEGMENTS.ALL_VOTERS],
    dynamicSegments: ["campaignVoters", "podcast", "guest"],
  },
};
```
Remove the now-unused imports (`PROP`, `SupporterPayload`) from `events.ts` if TypeScript flags them.

- [ ] **Step 6: Remove dead Phase-1 property subset from `constants/resend/properties.ts`**

Delete the `PHASE1_KEYS` const and the `PHASE1_PROPERTY_DEFS` export (lines 46-60).

- [ ] **Step 7: Wire the enricher into `recordSupporterEvent`**

Replace `ops-runner/src/services/resend/index.ts`:
```ts
import { EVENT_REGISTRY, DYNAMIC_SEGMENTS } from "../../shared";
import type { SupporterPayload } from "../../shared";
import type { ResendDeps } from "./types";
import { ensureSegments } from "./segments";
import { upsertContact } from "./contacts";
import { emitEvent } from "./events";
import { buildSupporterResendContactProperties } from "./enrich";

export { getResendClient, isResendSyncEnabled } from "./client";
export type { ResendDeps } from "./types";

export async function recordSupporterEvent(
  eventKey: string,
  payload: SupporterPayload,
  deps: ResendDeps
): Promise<void> {
  try {
    const entry = EVENT_REGISTRY[eventKey];
    if (!entry) {
      console.error(`[resend] unknown event key: ${eventKey}`);
      return;
    }
    // Gate honors alwaysOn (newsletter syncs even when the debug gate is off).
    if (!deps.enabled && !entry.alwaysOn) return;

    // 1. Segments — cache-first; create only what's missing → ids.
    const descriptors = [
      ...entry.globalSegments,
      ...entry.dynamicSegments.map((kind) => DYNAMIC_SEGMENTS[kind](payload)),
    ];
    const segmentIds = await ensureSegments(descriptors, deps);

    // 2. Universal enrichment → one contact write (properties + segments).
    const profile = await buildSupporterResendContactProperties(
      { email: payload.email, profileId: payload.userId ?? null },
      deps
    );
    await upsertContact(deps, {
      email: payload.email,
      firstName: profile.firstName ?? payload.firstName,
      lastName: profile.lastName ?? payload.lastName,
      properties: profile.properties,
      segmentIds,
    });

    // 3. Emit.
    await emitEvent(deps, entry.resendEvent, payload.email, {
      guest: payload.guest?.slug,
      podcast: payload.podcast?.slug,
    });
  } catch (err) {
    console.error("[resend] recordSupporterEvent failed", err);
  }
}
```

- [ ] **Step 8: Run the tests to verify they pass**

Run: `cd ops-runner && npx jest resendRegistry recordSupporterEvent resendEnrich resendContacts`
Expected: PASS.

- [ ] **Step 9: Typecheck (catches the `events.ts` import + the `guest?.slug` optional access)**

Run: `cd ops-runner && npm run typecheck`
Expected: PASS. (If `payload.guest?.slug` errors because `guest` is still required, that's fine for now — `guest`/`podcast` stay required in Foundation; revert the `?.` to `.` here. Optionalizing the payload lands in the question/topic plan.)

- [ ] **Step 10: Commit**

```bash
git add constants/resend/events.ts constants/resend/properties.ts ops-runner/src/services/resend/index.ts ops-runner/src/__tests__/resendRegistry.test.ts ops-runner/src/__tests__/recordSupporterEvent.test.ts
git commit -m "feat(resend): universal enricher replaces per-event properties; add alwaysOn gate"
```

---

### Task 6: Route honors `alwaysOn` (don't drop the job before queueing)

**Files:**
- Modify: `ops-runner/src/http/routes/resend.ts`
- Test: `ops-runner/src/__tests__/resendRoute.test.ts`

**Interfaces:**
- Consumes: `EVENT_REGISTRY` (from `../../shared`).

- [ ] **Step 1: Add a failing test**

In `ops-runner/src/__tests__/resendRoute.test.ts`, after the existing mocks add `EVENT_REGISTRY` to the `../../shared` surface and a new case:
```ts
jest.mock("../shared", () => ({
  EVENT_REGISTRY: { "campaign.voted": { resendEvent: "campaign.voted" }, "newsletter.subscribed": { resendEvent: "newsletter.subscribed", alwaysOn: true } },
}));
```
```ts
it("submits an alwaysOn event even when sync is disabled", async () => {
  (isResendSyncEnabled as jest.Mock).mockReturnValue(false);
  const nl = { ...body, eventKey: "newsletter.subscribed", sourceId: "newsletter:a@b.com" };
  const res = await request(app()).post("/resend/supporter-event").send(nl);
  expect(res.status).toBe(202);
  expect(resendSupporterEventJob.submit).toHaveBeenCalled();
});
```
(Keep the existing "short-circuits when disabled" test — it uses `campaign.voted`, which has no `alwaysOn`.)

- [ ] **Step 2: Run to verify it fails**

Run: `cd ops-runner && npx jest resendRoute`
Expected: FAIL — the disabled gate still short-circuits newsletter.

- [ ] **Step 3: Update the route gate**

In `ops-runner/src/http/routes/resend.ts`, add the import and change the gate:
```ts
import { EVENT_REGISTRY } from "../../shared";
```
```ts
  // Gate lives in the worker env; alwaysOn events (newsletter) bypass it.
  const alwaysOn = EVENT_REGISTRY[v.value.eventKey]?.alwaysOn === true;
  if (!isResendSyncEnabled() && !alwaysOn) {
    res.status(200).json(successResponse({ skipped: true }));
    return;
  }
```

- [ ] **Step 4: Run to verify it passes**

Run: `cd ops-runner && npx jest resendRoute`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add ops-runner/src/http/routes/resend.ts ops-runner/src/__tests__/resendRoute.test.ts
git commit -m "feat(resend): route honors alwaysOn so newsletter queues with the gate off"
```

---

### Task 7: `bootstrap-resend` provisions every registered event

**Files:**
- Modify: `ops-runner/src/scripts/bootstrap-resend.ts`
- Test: `ops-runner/src/__tests__/bootstrapResend.test.ts` (read first; adapt the event-count assertion)

**Interfaces:**
- Consumes: `EVENT_REGISTRY` (from `../shared`).

- [ ] **Step 1: Read the existing bootstrap test**

Run: `sed -n '1,120p' ops-runner/src/__tests__/bootstrapResend.test.ts`
Note how it asserts the event count and how it captures `post("/events", …)` calls.

- [ ] **Step 2: Update the test to expect one event def per registered event (failing)**

Change the events assertion so it expects `Object.keys(EVENT_REGISTRY).length` event-definition POSTs (today: 1; grows as events are added), and assert the posted `name` values equal the registry's `resendEvent`s. Import `EVENT_REGISTRY` from `../shared`.

- [ ] **Step 3: Run to verify it fails**

Run: `cd ops-runner && npx jest bootstrapResend`
Expected: FAIL — script still posts only `campaign.voted`.

- [ ] **Step 4: Update the script**

In `ops-runner/src/scripts/bootstrap-resend.ts`: change the import to add `EVENT_REGISTRY` and replace the single-event block (lines ~52-60) with a loop:
```ts
// 3. Event definitions — one per registered event (generic POST; no typed SDK surface).
for (const entry of Object.values(EVENT_REGISTRY)) {
  const { error: evErr } = await callResend(() =>
    deps.resend.post("/events", { name: entry.resendEvent })
  );
  if (evErr && !isResendAlreadyExists(evErr)) {
    console.error(`[provision] event ${entry.resendEvent} failed`, evErr);
  } else {
    events++;
  }
}
```
Update the import line:
```ts
import { CONTACT_PROPERTIES, GLOBAL_SEGMENTS, EVENT_REGISTRY, BASE_AUTOMATIONS } from "../shared";
```
(Remove the now-unused `RESEND_EVENTS` import if TypeScript flags it.)

- [ ] **Step 5: Run to verify it passes**

Run: `cd ops-runner && npx jest bootstrapResend && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ops-runner/src/scripts/bootstrap-resend.ts ops-runner/src/__tests__/bootstrapResend.test.ts
git commit -m "feat(resend): bootstrap provisions every registered event definition"
```

---

### Task 8: Namespace the vote `sourceId` at the call site

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts` (the `submitSupporterEvent` call — currently `sourceId: String(signature.id)`)

**Interfaces:**
- Consumes: `submitSupporterEvent` (unchanged); `RESEND_EVENTS.CAMPAIGN_VOTED`.

- [ ] **Step 1: Locate the call site**

Run: `grep -n "submitSupporterEvent\|sourceId" "pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts"`
Expected: a `sourceId: String(signature.id)` line inside the `fireResend` block.

- [ ] **Step 2: Namespace the sourceId**

Change `sourceId: String(signature.id)` to:
```ts
sourceId: `voted:${signature.id}`,
```
(This frees the bare `<id>` so a future `comment:<id>` from the same signature row won't collide in the dedupe queue.)

- [ ] **Step 3: Typecheck the Next app**

Run: `npx tsc --noEmit`
Expected: PASS (no type changes — string literal only).

- [ ] **Step 4: Commit**

```bash
git add "pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts"
git commit -m "feat(resend): namespace vote sourceId as voted:<id> for per-event dedupe"
```

---

### Task 9: Docs + full green check

**Files:**
- Modify: `docs/archive/resend/architecture.md`
- Modify: `docs/tech-debt.md`

- [ ] **Step 1: Update the architecture doc**

In `docs/archive/resend/architecture.md`, add a short "Universal contact enrichment" subsection: the `build_supporter_resend_contact_properties` RPC + `buildSupporterResendContactProperties` helper, that every event writes the full property set, the `supporter_type` precedence (Task 2 list), and the `alwaysOn` flag + dual gate-check. Also back-fill the tunables the PR audit flagged: `RESEND_MIN_INTERVAL_MS = 250` (≈4/s), retry backoff `[500,1000,2000]` / `MAX_RETRIES = 3`, route status codes `202` (new) / `200` (deduped or skipped). Update the phasing line: Phase 4 wires all user-action events; Foundation (this PR) retrofits `campaign.voted` onto the enricher.

- [ ] **Step 2: Update tech-debt**

In `docs/tech-debt.md` (Resend section): mark `supporter_type` precedence and `total_*` rollups as **[DONE — Phase 4 Foundation]** (derived from DB via the enricher RPC; monotonic). Keep open: non-API vote paths unsynced, prod backfill, newsletter dual-write (accepted), `WORKER_API_KEY → OPS_RUNNER_API_KEY` rename.

- [ ] **Step 3: Full green check**

Run:
```bash
cd ops-runner && npm test && npm run typecheck
cd .. && npx tsc --noEmit
MIGRATION_BASE=dLogos npm run migrations:check-order
```
Expected: all PASS.

- [ ] **Step 4: Commit**

```bash
git add docs/archive/resend/architecture.md docs/tech-debt.md
git commit -m "docs(resend): Phase 4 Foundation — universal enricher, supporter_type, alwaysOn"
```

---

## Self-Review notes (resolved)

- **Spec coverage:** §1 enricher → Tasks 1-3; `supporter_type` precedence → Task 2; §2 `EventEffect` shape change → Task 5 (new segment factories + optional payload deferred to the per-event plans where partial context first occurs); §3 `sourceId` namespacing → Task 8; alwaysOn dual gate-check → Tasks 5-6; §4 RPC migration + bootstrap-iterate → Tasks 1, 7; §5 docs/tech-debt → Task 9.
- **Out of Foundation scope (by design):** new per-action segment factories (`campaignBoosters`/etc.) and optional `guest`/`podcast` payload + scope-aware segment derivation land in their per-event plans (comment/boost/share/question-topic). Foundation keeps `guest`/`podcast` required; the vote always supplies them.
- **Type consistency:** `Record<string, string | number>` is used consistently across `enrich.ts`, `UpsertContactInput`, and the contact write. `deriveSupporterType(SupporterCounts)` and `SUPPORTER_TYPES` names match between Tasks 2 and 3.
