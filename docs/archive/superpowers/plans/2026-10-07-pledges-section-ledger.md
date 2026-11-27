# Pledges Section Ledger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the nomination page's Pledges section as the approved "ledger" (money on the left; the causes on the right as rows with their own totals and a filling line), give every Pledge button the metallic gold, and turn Key Catalysts into a swipe rail on phones.

**Architecture:** One new SQL function sums pledges per cause through the existing `pledge_counts_publicly` predicate. A `cache()`d service-role loader feeds it into the page's wave-2 reads, and a pure view model decides what each cause row shows. The section stays a server component; one small client island (`CauseLedger`) owns which row is open and the line beside it, with each row's head and detail passed in as server-rendered nodes. The gold is plain CSS in `styles/global.css`, named once in `backingButtonFill.ts`.

**Tech Stack:** Next 16 App Router (RSC plus one client island), React 19, CSS modules with container queries, Supabase (Postgres function, pgTAP), Jest 30 + Testing Library on jsdom 26, Playwright against a demo-mode build.

**Spec:** `docs/superpowers/specs/2026-10-07-pledges-section-ledger-design.md`

**Branch and worktree:** PR #2443, `feature/pledge-flow-improvements`, `.claude/worktrees/pledge-ux`. The other pledge agent works on `feature/pledge-flow-b` in `.claude/worktrees/pledge-ux-b`; nothing here touches its files.

**Paths.** The route directory contains brackets and parentheses, which zsh treats as globs and jest's `--testPathPatterns` treats as regex. Every command block starts from:

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/pledge-ux
N='app/(app)/podcasts/[slug]/guests/[xHandle]'
```

and runs route tests with `npx jest --runTestsByPath "$N/…"` (literal paths). In prose and file lists, `NOM/` means `$N/`.

## Global Constraints

- Copy register (`docs/german-copy.md`): no exclamation marks, no em dashes, numerals ("one of 3 causes"), "pledged" never "raised".
- "Be the first" only when the per-cause read SUCCEEDED and found nothing for that cause. A failed per-cause read, or a failed pledge read, shows no cause amounts at all.
- Per-cause totals count through `public.pledge_counts_publicly(status, conditional_status)`; pledges with no `recipient_organization_id` are left out. Nothing sums the cause figures into a second total.
- New SQL is service role only: `REVOKE ALL … FROM PUBLIC, anon, authenticated; GRANT EXECUTE … TO service_role`.
- Repeated class strings live in a CSS module. Dark rules are written `:global(.dark) .x`; never `@apply` a `dark:` or `group-*` variant in a module (g202).
- A CSS custom property passed through React `style` is a string (g82).
- Nothing time-, random- or motion-dependent in a server render (g116). Motion is decided after hydration.
- Reduced motion: no rotation, the open row's line drawn full, no sheen, no hover lift.
- External images go through `getProxiedImageUrl` (`organizationLogoUrl` and `organizationBackdropUrl` already do).
- Before every commit `git rev-parse --abbrev-ref HEAD` prints `feature/pledge-flow-improvements`, and `git add` names paths (never `-A`).
- The migration: `npm run migrations:check-order` after committing (it reads committed trees, g103). The user approves it (n13).
- No per-task `tsc` or eslint runs; both run once in Task 9.

## Review Focus

1. **The ledger scrolled out of view:** the rotation holds and resumes where it was when the fan scrolls back. (Task 5: "holds while the list is out of view".)
2. **A finger on a phone:** a finger passing over is not a hover, so nothing sticks held after a tap; a finger resting on the causes holds; a scroll gesture's `pointercancel` lets go. (Task 5: the touch test, on a PointerEvent stand-in because jsdom has none.)
3. **Play after Pause with the pointer or focus still on the control:** it plays. Holds cover the causes only, and the pause control sits outside them. (Task 5: "Pause holds; Play plays…".)
4. **The rotation never moves the page:** every open cause is the same height whatever it has: no photo, no mission, no EIN, no amount. (Task 6: the detail always renders its media, mission, meta and two trust lines, and a test pins it; Task 9: Playwright measures the ledger at each open row.)
5. **Partial money data never misleads:** a failed per-cause read, a failed pledge read, or legacy pledges with no cause never produce "Be the first", a stray amount, or a sum line. (Task 1 pgTAP leaves no-cause pledges out; Task 2 tests the view model and the loader's failure path; Task 6 tests both failed reads.)

---

### Task 1: Per-cause totals in SQL

**Files:**
- Create: `supabase/migrations/20261012120000_nomination_pledge_totals_by_cause.sql`
- Test: `supabase/tests/database/pledging/nomination_pledge_totals_by_cause.test.sql`

**Interfaces:**
- Produces: `public.get_public_nomination_pledge_totals_by_cause(p_podcast_id uuid, p_nominee_profile_id uuid) RETURNS TABLE(organization_id uuid, total_amount_cents bigint, unique_backers bigint)`.

- [ ] **Step 1: Write the pgTAP test**

```sql
-- get_public_nomination_pledge_totals_by_cause (20261012120000): what each cause on a
-- nomination has been pledged. Under test: the same predicate as the headline total
-- (pledge_counts_publicly), private backers counted, pledges with no cause left out,
-- other nominees kept out, and service-role-only access.
BEGIN;
\i supabase/tests/fixtures/_load.sql

SELECT plan(8);

INSERT INTO public.verified_organizations
  (id, name, website_url, display_description, ein, is_501c3_verified, is_active)
VALUES
  ('00000000-0000-4000-8000-0000000004a1', 'Cause Org A', 'https://a.test', 'A.', '12-0000001', true, true),
  ('00000000-0000-4000-8000-0000000004a2', 'Cause Org B', 'https://b.test', 'B.', '12-0000002', true, true);

-- Lex x @elonmusk. One counting pledge per backer (the nomination slot index allows no more).
--   Org A: 1000 (backer 1, confirmed/active) + 700 (backer 5, confirmed/failed: a curable
--          decline still counts publicly) = 1700, 2 backers.
--   Org B: 2500 (backer 2, PRIVATE) = 2500, 1 backer.
--   No cause: 300 (backer 3). Counts in the headline total, not here.
--   Org A, revoked: 9900 (backer 8, canceled/canceled). Does not count.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status, is_public, recipient_organization_id)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', b.backer, p.id, b.cents, 0, 0, 100, b.status, b.cond, b.pub, b.org
FROM public.profiles p,
  (VALUES
    ('aaaaaaaa-aaaa-aaaa-aaaa-000000000001'::uuid, 1000, 'confirmed', 'active',   TRUE,  '00000000-0000-4000-8000-0000000004a1'::uuid),
    ('aaaaaaaa-aaaa-aaaa-aaaa-000000000005'::uuid,  700, 'confirmed', 'failed',   TRUE,  '00000000-0000-4000-8000-0000000004a1'::uuid),
    ('aaaaaaaa-aaaa-aaaa-aaaa-000000000002'::uuid, 2500, 'confirmed', 'active',   FALSE, '00000000-0000-4000-8000-0000000004a2'::uuid),
    ('aaaaaaaa-aaaa-aaaa-aaaa-000000000003'::uuid,  300, 'confirmed', 'active',   TRUE,  NULL::uuid),
    ('aaaaaaaa-aaaa-aaaa-aaaa-000000000008'::uuid, 9900, 'canceled',  'canceled', TRUE,  '00000000-0000-4000-8000-0000000004a1'::uuid)
  ) AS b(backer, cents, status, cond, pub, org)
WHERE p.x_handle = '@elonmusk';

-- Lex x @sama: a pledge to Org A on ANOTHER nominee. Must not leak in.
INSERT INTO public.podcast_pledges
  (podcast_id, backer_id, nominee_profile_id, total_amount_cents, send_now_amount_cents,
   split_now_percent, split_later_percent, status, conditional_status, recipient_organization_id)
SELECT 'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-000000000004', p.id,
       400, 0, 0, 100, 'confirmed', 'active', '00000000-0000-4000-8000-0000000004a1'
FROM public.profiles p WHERE p.x_handle = '@sama';

CREATE TEMP TABLE elon_causes AS
SELECT * FROM public.get_public_nomination_pledge_totals_by_cause(
  'aaaaaaaa-aaaa-aaaa-aaaa-200000000001',
  (SELECT id FROM public.profiles WHERE x_handle = '@elonmusk')
);

SELECT is((SELECT count(*) FROM elon_causes), 2::bigint, 'one row per cause with countable pledges');
SELECT is((SELECT total_amount_cents FROM elon_causes WHERE organization_id = '00000000-0000-4000-8000-0000000004a1'),
          1700::bigint, 'a cause sums its countable pledges, a declined charge included, a revoked one not');
SELECT is((SELECT unique_backers FROM elon_causes WHERE organization_id = '00000000-0000-4000-8000-0000000004a1'),
          2::bigint, 'a cause counts its distinct backers');
SELECT is((SELECT total_amount_cents FROM elon_causes WHERE organization_id = '00000000-0000-4000-8000-0000000004a2'),
          2500::bigint, 'a private backer''s money counts for its cause');
SELECT is((SELECT count(*) FROM elon_causes WHERE organization_id IS NULL), 0::bigint,
          'pledges that name no cause are left out');
SELECT is(
  (SELECT total_amount_cents FROM public.get_public_nomination_pledge_totals_by_cause(
     'aaaaaaaa-aaaa-aaaa-aaaa-200000000001', (SELECT id FROM public.profiles WHERE x_handle = '@sama'))),
  400::bigint, 'another nominee''s pledges stay on that nominee');
SELECT ok(NOT has_function_privilege('anon', 'public.get_public_nomination_pledge_totals_by_cause(uuid, uuid)', 'EXECUTE'),
          'anon cannot call it');
SELECT ok(NOT has_function_privilege('authenticated', 'public.get_public_nomination_pledge_totals_by_cause(uuid, uuid)', 'EXECUTE'),
          'authenticated cannot call it');

SELECT * FROM finish();
ROLLBACK;
```

- [ ] **Step 2: Write the migration**

```sql
-- get_public_nomination_pledge_totals_by_cause: what each cause on a nomination has been pledged.
--
-- The Pledges section lists up to 3 causes per nomination (20261008100000), each with its own
-- pledged total (docs/superpowers/specs/2026-10-07-pledges-section-ledger-design.md). The headline
-- total comes from get_public_podcast_pledge_stats; this is the same money split by the cause each
-- pledge names, counted through the same predicate, so a cause's figure can never count a pledge
-- the headline does not.
--
-- A pledge with no recipient_organization_id counts in the headline total but belongs to no
-- cause, so it is left out here rather than credited to a guess. unique_backers has the same
-- COUNT(DISTINCT backer_id) shape as the headline's: a private backer counts.
--
-- Service role only, like every pledge read; the page reads it through its service-role loader.
CREATE OR REPLACE FUNCTION public.get_public_nomination_pledge_totals_by_cause(
  p_podcast_id UUID,
  p_nominee_profile_id UUID
)
RETURNS TABLE(
  organization_id UUID,
  total_amount_cents BIGINT,
  unique_backers BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    pp.recipient_organization_id AS organization_id,
    COALESCE(SUM(pp.total_amount_cents), 0)::bigint AS total_amount_cents,
    COUNT(DISTINCT pp.backer_id)::bigint AS unique_backers
  FROM public.podcast_pledges pp
  WHERE pp.podcast_id = p_podcast_id
    AND pp.nominee_profile_id = p_nominee_profile_id
    AND pp.recipient_organization_id IS NOT NULL
    AND public.pledge_counts_publicly(pp.status, pp.conditional_status)
  GROUP BY pp.recipient_organization_id;
$$;

COMMENT ON FUNCTION public.get_public_nomination_pledge_totals_by_cause(UUID, UUID) IS
  'Public pledge totals for one nomination, one row per cause (recipient_organization_id). '
  'Counted through pledge_counts_publicly, the predicate behind the headline total. Pledges '
  'that name no cause are left out. Service role only.';

REVOKE ALL ON FUNCTION public.get_public_nomination_pledge_totals_by_cause(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_nomination_pledge_totals_by_cause(UUID, UUID)
  TO service_role;
```

- [ ] **Step 3: Commit, then check the order** (the check reads committed trees, g103)

```bash
git rev-parse --abbrev-ref HEAD
git add supabase/migrations/20261012120000_nomination_pledge_totals_by_cause.sql supabase/tests/database/pledging/nomination_pledge_totals_by_cause.test.sql
git commit -m "feat(pledging): per-cause pledge totals for a nomination"
git fetch origin main develop && npm run migrations:check-order
```
Expected: the new migration is listed as later than both heads. The pgTAP file runs on the PR's Supabase preview branch in Task 9.

---

### Task 2: The cause view model, the loader and the page read

**Files:**
- Create: `NOM/_lib/pledgeCauses.ts`
- Test: `NOM/_lib/__tests__/pledgeCauses.test.ts`
- Test: `NOM/_lib/__tests__/pledgeTotalsByCause.test.ts`
- Modify: `NOM/_lib/gapLoaders.ts` (new loader after `loadNominationPledgeActivity`)
- Modify: `NOM/_lib/pageData.ts` (`createCoreData`, `preloadCoreWave`)
- Modify: `mocks/demo/supabase/rpcs/pledging.ts`, `mocks/demo/supabase/rpcs/registry.ts` (a handler, so the build-enforced `coverage.test.ts` stays green)

**Interfaces:**
- Produces: `type CausePledgeTotals = Record<string, { cents: number; backers: number }>`; `type CauseAmount = {kind:"total"; cents:number; backers:number} | {kind:"first"} | {kind:"unknown"} | {kind:"hidden"}`; `interface CauseRow { id: string; beneficiary: PublicBeneficiaryResponse; amount: CauseAmount }`; `toCausePledgeTotals(rows: unknown): CausePledgeTotals`; `buildCauseRows(causes: PublicBeneficiaryResponse[], totals: CausePledgeTotals | null): CauseRow[]`; `loadNominationPledgeTotalsByCause(podcastId: string, nomineeProfileId: string): Promise<CausePledgeTotals | null>`; `model.data.pledgeTotalsByCause(): Promise<CausePledgeTotals | null>`; demo handler `getPublicNominationPledgeTotalsByCause`.

- [ ] **Step 1: Write the failing view-model test**

```ts
// NOM/_lib/__tests__/pledgeCauses.test.ts
import { buildCauseRows, toCausePledgeTotals } from "../pledgeCauses";
import type { PublicBeneficiaryResponse } from "@/interfaces/pledge";

const cause = (id: string, position?: number): PublicBeneficiaryResponse => ({
  organization: { id, name: `Org ${id}`, ein: null, website_url: "https://x.test", display_description: "" },
  assignment_id: null,
  set_by_role: "admin",
  ...(position === undefined ? {} : { position }),
});

describe("toCausePledgeTotals", () => {
  it("reads bigints that arrive as strings", () => {
    expect(toCausePledgeTotals([{ organization_id: "a", total_amount_cents: "95000", unique_backers: "4" }])).toEqual({
      a: { cents: 95000, backers: 4 },
    });
  });
  it("skips rows without an organization id and survives a non-array", () => {
    expect(toCausePledgeTotals([{ total_amount_cents: 5 }, null])).toEqual({});
    expect(toCausePledgeTotals(null)).toEqual({});
  });
});

describe("buildCauseRows", () => {
  it("hides the amount when there is one cause", () => {
    expect(buildCauseRows([cause("a")], { a: { cents: 500, backers: 1 } })[0].amount).toEqual({ kind: "hidden" });
  });
  it("shows each cause's total, and Be the first only for a cause the read found nothing for", () => {
    const rows = buildCauseRows([cause("a", 1), cause("b", 2), cause("c", 3)], {
      a: { cents: 95000, backers: 4 },
      b: { cents: 0, backers: 0 },
    });
    expect(rows.map((r) => r.amount)).toEqual([
      { kind: "total", cents: 95000, backers: 4 },
      { kind: "first" },
      { kind: "first" },
    ]);
  });
  it("never says Be the first when the read failed", () => {
    expect(buildCauseRows([cause("a"), cause("b")], null).map((r) => r.amount.kind)).toEqual(["unknown", "unknown"]);
  });
  it("orders by position, and keeps the given order when positions are absent", () => {
    expect(buildCauseRows([cause("b", 2), cause("a", 1)], {}).map((r) => r.id)).toEqual(["a", "b"]);
    expect(buildCauseRows([cause("x"), cause("y")], {}).map((r) => r.id)).toEqual(["x", "y"]);
  });
});
```

- [ ] **Step 2: Write the failing loader test** (the loader is `cache()`d, so every case asks about its own podcast)

```ts
// NOM/_lib/__tests__/pledgeTotalsByCause.test.ts
const rpc = jest.fn();
jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: () => ({ rpc }),
  createBackendSupabaseClient: () => ({ rpc }),
}));
// gapLoaders wraps another loader in unstable_cache at module scope.
jest.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import { loadNominationPledgeTotalsByCause } from "../gapLoaders";

beforeEach(() => {
  rpc.mockReset();
  jest.spyOn(console, "error").mockImplementation(() => {});
});

it("reads each cause's total through the service-role function", async () => {
  rpc.mockResolvedValueOnce({
    data: [{ organization_id: "org-a", total_amount_cents: "95000", unique_backers: "4" }],
    error: null,
  });
  await expect(loadNominationPledgeTotalsByCause("pod-1", "nom-1")).resolves.toEqual({ "org-a": { cents: 95000, backers: 4 } });
  expect(rpc).toHaveBeenCalledWith("get_public_nomination_pledge_totals_by_cause", {
    p_podcast_id: "pod-1",
    p_nominee_profile_id: "nom-1",
  });
});

it("answers null, never an empty lookup, when the function errors", async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: "function does not exist" } });
  await expect(loadNominationPledgeTotalsByCause("pod-2", "nom-1")).resolves.toBeNull();
});

it("answers null when the call throws", async () => {
  rpc.mockRejectedValueOnce(new Error("network"));
  await expect(loadNominationPledgeTotalsByCause("pod-3", "nom-1")).resolves.toBeNull();
});
```

- [ ] **Step 3: Run both to see them fail**

Run: `npx jest --runTestsByPath "$N/_lib/__tests__/pledgeCauses.test.ts" "$N/_lib/__tests__/pledgeTotalsByCause.test.ts"`
Expected: FAIL, `Cannot find module '../pledgeCauses'` and `loadNominationPledgeTotalsByCause is not a function`.

- [ ] **Step 4: Write the view model**

```ts
// NOM/_lib/pledgeCauses.ts
import type { PublicBeneficiaryResponse } from "@/interfaces/pledge";

/**
 * WHAT EACH CAUSE ROW SHOWS (docs/superpowers/specs/2026-10-07-pledges-section-ledger-design.md, L1/L5).
 *
 * Decided here, once, so the section and its tests agree. The rule that matters: "Be the
 * first" says nobody has pledged to this cause, so it is only said when the per-cause read
 * SUCCEEDED and found nothing. A failed read is "unknown" and shows no amount. One cause shows
 * no amount at all, because the headline total already says it.
 */

/** What each cause has been pledged, keyed by organization id. */
export type CausePledgeTotals = Record<string, { cents: number; backers: number }>;

export type CauseAmount =
  | { kind: "total"; cents: number; backers: number }
  | { kind: "first" }
  | { kind: "unknown" }
  | { kind: "hidden" };

export interface CauseRow {
  id: string;
  beneficiary: PublicBeneficiaryResponse;
  amount: CauseAmount;
}

/** The RPC's rows (bigints arrive as strings) as a lookup by organization id. */
export function toCausePledgeTotals(rows: unknown): CausePledgeTotals {
  const totals: CausePledgeTotals = {};
  if (!Array.isArray(rows)) return totals;
  for (const row of rows as Array<Record<string, unknown> | null>) {
    const id = row?.organization_id;
    if (typeof id !== "string" || !id) continue;
    totals[id] = {
      cents: Number(row?.total_amount_cents ?? 0) || 0,
      backers: Number(row?.unique_backers ?? 0) || 0,
    };
  }
  return totals;
}

export function buildCauseRows(causes: PublicBeneficiaryResponse[], totals: CausePledgeTotals | null): CauseRow[] {
  const ordered = causes
    .map((beneficiary, index) => ({ beneficiary, rank: beneficiary.position ?? index + 1, index }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ beneficiary }) => beneficiary);
  const several = ordered.length > 1;
  return ordered.map((beneficiary) => {
    const id = beneficiary.organization.id;
    const total = totals?.[id];
    const amount: CauseAmount = !several
      ? { kind: "hidden" }
      : totals === null
        ? { kind: "unknown" }
        : total && total.cents > 0
          ? { kind: "total", cents: total.cents, backers: total.backers }
          : { kind: "first" };
    return { id, beneficiary, amount };
  });
}
```

- [ ] **Step 5: Write the loader** in `NOM/_lib/gapLoaders.ts`, after `loadNominationPledgeActivity` (add the import at the top with the others):

```ts
import { toCausePledgeTotals, type CausePledgeTotals } from "./pledgeCauses";
```

```ts
/**
 * What each cause on this nomination has been pledged, for the Pledges ledger (20261012120000).
 * Service role, like every pledge read. `null` means the read failed, which the ledger shows as
 * "no amounts", never as "Be the first".
 */
export const loadNominationPledgeTotalsByCause = cache(
  async (podcastId: string, nomineeProfileId: string): Promise<CausePledgeTotals | null> => {
    try {
      const admin = createBackendServiceRoleClient();
      const { data, error } = await timedQuery(
        "pledgeTotalsByCause",
        admin.rpc("get_public_nomination_pledge_totals_by_cause", {
          p_podcast_id: podcastId,
          p_nominee_profile_id: nomineeProfileId,
        }),
        { slug: podcastId, nomineeSlug: nomineeProfileId },
      );
      if (error) {
        console.error("[nomination] pledge totals by cause failed", { podcastId, error });
        return null;
      }
      return toCausePledgeTotals(data);
    } catch (error) {
      console.error("[nomination] pledge totals by cause threw", { podcastId, error });
      return null;
    }
  },
);
```

- [ ] **Step 6: Wire the page read** in `NOM/_lib/pageData.ts`. Change the import to

```ts
import { loadNominationPledgeActivity, loadNominationPledgeTotalsByCause, loadRecentVotes, loadSignaturesPage } from "./gapLoaders";
```
add inside `createCoreData`'s returned object, after `pledgeActivity`:

```ts
    /** What each cause has been pledged (the Pledges ledger). Only when the show takes pledges. */
    pledgeTotalsByCause: () =>
      core.pledgeEnabled && nomineeProfileId
        ? loadNominationPledgeTotalsByCause(podcastId, nomineeProfileId)
        : Promise.resolve(null),
```
and in `preloadCoreWave` add `void data.pledgeTotalsByCause();` after `void data.pledgeActivity();`.

- [ ] **Step 7: Register a demo handler.** Append to `mocks/demo/supabase/rpcs/pledging.ts`:

```ts
/*
 * get_public_nomination_pledge_totals_by_cause (20261012120000): what each cause on a
 * nomination has been pledged. Demo mode has no pledge rows, so this is the real function's
 * answer over an empty podcast_pledges: no rows.
 */
export const getPublicNominationPledgeTotalsByCause: RpcHandler = () => [];
```
In `mocks/demo/supabase/rpcs/registry.ts`, add `getPublicNominationPledgeTotalsByCause` to the `./pledging` import and register `get_public_nomination_pledge_totals_by_cause: getPublicNominationPledgeTotalsByCause,` after `get_public_pledge_activity`.

- [ ] **Step 8: Run the tests**

Run: `npx jest --runTestsByPath "$N/_lib/__tests__/pledgeCauses.test.ts" "$N/_lib/__tests__/pledgeTotalsByCause.test.ts" && npx jest mocks/demo`
Expected: PASS (6 + 3 tests, and the demo suites including `coverage.test.ts`).

- [ ] **Step 9: Commit**

```bash
git rev-parse --abbrev-ref HEAD
git add "$N/_lib/pledgeCauses.ts" "$N/_lib/__tests__/pledgeCauses.test.ts" "$N/_lib/__tests__/pledgeTotalsByCause.test.ts" "$N/_lib/gapLoaders.ts" "$N/_lib/pageData.ts" mocks/demo/supabase/rpcs/pledging.ts mocks/demo/supabase/rpcs/registry.ts
git commit -m "feat(nomination): per-cause pledge totals read and the cause row view model"
```

---

### Task 3: The pledge gold

**Files:**
- Modify: `styles/global.css` (append at the end, after the `@tailwind` directives, outside any `@layer`)
- Modify: `lib/nomination/backingButtonFill.ts`
- Test: `lib/nomination/__tests__/backingButtonFill.test.ts`

**Interfaces:**
- Produces: `BACKING_FILL_PLEDGE = "border border-transparent pledge-gold"`; `BACKING_FILL_PLEDGE_HERO`; global classes `.pledge-gold`, `.pledge-gold-glow`; keyframes `pledge-gold-sheen`.

- [ ] **Step 1: Write the failing test**

```ts
// lib/nomination/__tests__/backingButtonFill.test.ts
import fs from "fs";
import path from "path";
import { BACKING_FILL_BOOST, BACKING_FILL_PLEDGE, BACKING_FILL_PLEDGE_HERO } from "../backingButtonFill";

const css = fs.readFileSync(path.join(process.cwd(), "styles/global.css"), "utf8");

it("paints every Pledge button with the one gold material", () => {
  expect(BACKING_FILL_PLEDGE.split(" ")).toContain("pledge-gold");
  expect(BACKING_FILL_PLEDGE).not.toMatch(/bg-\[#/);
});

it("gives the section's button the same gold plus its glow", () => {
  expect(BACKING_FILL_PLEDGE_HERO.startsWith(BACKING_FILL_PLEDGE)).toBe(true);
  expect(BACKING_FILL_PLEDGE_HERO.split(" ")).toContain("pledge-gold-glow");
});

it("keeps pledge and boost apart", () => {
  expect(BACKING_FILL_BOOST).not.toContain("pledge-gold");
});

it("defines the gold as plain CSS no content set can purge, with motion off on request", () => {
  expect(css).toMatch(/\n\.pledge-gold \{/);
  expect(css).toMatch(/\.pledge-gold\.pledge-gold-glow \{/);
  expect(css).toMatch(/@keyframes pledge-gold-sheen/);
  const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)", css.indexOf("\n.pledge-gold {")));
  expect(reduced).toMatch(/\.pledge-gold-glow::after\s*\{\s*display: none;/);
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest --runTestsByPath lib/nomination/__tests__/backingButtonFill.test.ts`
Expected: FAIL (`BACKING_FILL_PLEDGE_HERO` is undefined).

- [ ] **Step 3: Append the gold to `styles/global.css`**

```css
/* ─── THE PLEDGE GOLD ─────────────────────────────────────────────────────────
 * The one material a Pledge button wears, named in lib/nomination/backingButtonFill.ts.
 * Plain CSS, after the utilities and outside @layer on purpose: neither tree's Tailwind
 * content set can purge it, and it wins over a utility of equal specificity.
 *   .pledge-gold       gradient fill, lit top edge, gold rim. Every Pledge button.
 *   .pledge-gold-glow  the Pledges section's button only: a soft glow and a slow pass of
 *                      light. The pass and the hover lift are off under reduced motion.
 * Label #2a1c03 on the darkest stop (#eaa732) is above 7:1.
 */
.pledge-gold {
  color: #2a1c03;
  background-color: #f6bd46;
  background-image: linear-gradient(180deg, #ffe39b 0%, #ffd26c 34%, #f6bd46 70%, #eaa732 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.75),
    inset 0 -1px 0 rgba(138, 88, 8, 0.28),
    0 0 0 1px rgba(181, 124, 24, 0.5),
    0 1px 2px rgba(122, 78, 6, 0.2);
  transition-property: transform, box-shadow, filter;
  transition-duration: 220ms, 350ms, 350ms;
  transition-timing-function: cubic-bezier(0.2, 0, 0, 1);
}
.pledge-gold:hover {
  filter: saturate(1.06) brightness(1.02);
}
.dark .pledge-gold {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.7),
    inset 0 -1px 0 rgba(138, 88, 8, 0.3),
    0 0 0 1px rgba(255, 214, 125, 0.45),
    0 1px 2px rgba(0, 0, 0, 0.3);
}
.pledge-gold.pledge-gold-glow {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.75),
    inset 0 -1px 0 rgba(138, 88, 8, 0.28),
    0 0 0 1px rgba(181, 124, 24, 0.5),
    0 1px 2px rgba(122, 78, 6, 0.2),
    0 10px 24px -8px rgba(226, 158, 42, 0.62);
}
.pledge-gold.pledge-gold-glow:hover {
  transform: translateY(-1px);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.8),
    inset 0 -1px 0 rgba(138, 88, 8, 0.28),
    0 0 0 1px rgba(181, 124, 24, 0.55),
    0 2px 4px rgba(122, 78, 6, 0.2),
    0 16px 34px -10px rgba(226, 158, 42, 0.78);
}
.pledge-gold.pledge-gold-glow:active {
  transform: translateY(0) scale(0.97);
  transition-duration: 80ms;
}
.dark .pledge-gold.pledge-gold-glow {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.7),
    inset 0 -1px 0 rgba(138, 88, 8, 0.3),
    0 0 0 1px rgba(255, 214, 125, 0.45),
    0 0 0 4px rgba(255, 204, 95, 0.06),
    0 12px 36px -10px rgba(255, 184, 64, 0.6),
    0 0 54px -14px rgba(255, 204, 95, 0.5);
}
.dark .pledge-gold.pledge-gold-glow:hover {
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.75),
    inset 0 -1px 0 rgba(138, 88, 8, 0.3),
    0 0 0 1px rgba(255, 220, 140, 0.6),
    0 0 0 5px rgba(255, 204, 95, 0.09),
    0 16px 44px -10px rgba(255, 184, 64, 0.75),
    0 0 70px -14px rgba(255, 204, 95, 0.62);
}
.pledge-gold-glow::before {
  content: "";
  position: absolute;
  z-index: -1;
  left: 3px;
  right: 3px;
  top: 2px;
  height: 46%;
  border-radius: 999px 999px 60% 60% / 999px 999px 100% 100%;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.62), rgba(255, 255, 255, 0));
  pointer-events: none;
}
.pledge-gold-glow::after {
  content: "";
  position: absolute;
  z-index: 1;
  top: -40%;
  bottom: -40%;
  left: 0;
  width: 34%;
  background: linear-gradient(100deg, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.55) 50%, rgba(255, 255, 255, 0) 100%);
  transform: translateX(-160%) skewX(-18deg);
  animation: pledge-gold-sheen 7.5s cubic-bezier(0.45, 0, 0.25, 1) 1.4s infinite;
  mix-blend-mode: soft-light;
  pointer-events: none;
}
@keyframes pledge-gold-sheen {
  0% {
    transform: translateX(-160%) skewX(-18deg);
  }
  18%,
  100% {
    transform: translateX(400%) skewX(-18deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pledge-gold-glow::after {
    display: none;
  }
  .pledge-gold.pledge-gold-glow:hover {
    transform: none;
  }
}
```

- [ ] **Step 4: Update `lib/nomination/backingButtonFill.ts`.** Replace the `BACKING_FILL_PLEDGE` block (its comment and the constant) with:

```ts
/**
 * THE GOLD (round 3, 2026-10-07): the product owner asked for "a bit of shine, more gold,
 * a subtle glow" over the flat fill round 2 settled on. Round 2's lesson still holds (one
 * confident saturated fill, never a pale wash), so the fill stays opaque and vivid; what
 * changed is that it is now a MATERIAL: a top-lit gradient, a lit edge and a gold rim,
 * defined once as `.pledge-gold` in styles/global.css (plain CSS, so no content set can
 * purge it). The transparent border keeps this control's box metrics identical to boost's.
 */
export const BACKING_FILL_PLEDGE = "border border-transparent pledge-gold";

/**
 * The Pledges section's own button: the same gold plus `.pledge-gold-glow`, a soft glow and
 * a slow pass of light (off under reduced motion). Only the section's big button wears it,
 * so a rail or step button never competes with it.
 */
export const BACKING_FILL_PLEDGE_HERO = `${BACKING_FILL_PLEDGE} pledge-gold-glow`;
```

- [ ] **Step 5: Run the test to see it pass**

Run: `npx jest --runTestsByPath lib/nomination/__tests__/backingButtonFill.test.ts` → PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git rev-parse --abbrev-ref HEAD
git add styles/global.css lib/nomination/backingButtonFill.ts lib/nomination/__tests__/backingButtonFill.test.ts
git commit -m "feat(pledging): the pledge gold becomes a material, with a glow on the section's button"
```

---

### Task 4: The section's new copy

**Files:**
- Modify: `lib/nomination/nominationPledgeCopy.ts` (`NOMINATION_PLEDGE_SECTION_COPY`, `collectNominationPledgeCopy`)
- Test: the existing register net, `lib/pledging/__tests__/copyRegister.test.ts` and `components/nomination/__tests__/nominationPledgeCopyOrigin.test.ts`

**Interfaces:**
- Produces on `NOMINATION_PLEDGE_SECTION_COPY`: `subtitleManyCauses(count)`, `ledgerLabel`, `causeFirst`, `causeBackers(count)`, `causeNoPledges`, `latestPledgesLabel`, `ledgerPause`, `ledgerPlay`, `websiteLabel`.

- [ ] **Step 1: Add the members** inside `NOMINATION_PLEDGE_SECTION_COPY`, after `beneficiaryPickLead`:

```ts
  /* ── The ledger (2026-10-07) ─────────────────────────────────────────── */

  /** Two or three causes: the subtitle counts them; the ledger names them. */
  subtitleManyCauses: (count: number) =>
    `Backers can pledge money to one of ${count} causes to show their support for this dialogue.`,
  ledgerLabel: "Where your pledge goes",
  /** A cause the per-cause read found no pledges for. Never shown when that read failed. */
  causeFirst: "Be the first",
  causeBackers: (count: number) =>
    count === 1 ? "Pledged by 1 backer" : `Pledged by ${count.toLocaleString()} backers`,
  causeNoPledges: "No pledges to this cause yet.",
  latestPledgesLabel: "Latest pledges",
  /** The ledger's pause control: its name switches with what it will do (the WAI carousel pattern). */
  ledgerPause: "Pause the list",
  ledgerPlay: "Play the list",
  websiteLabel: "Website",
```

- [ ] **Step 2: Render the two new functions** in `collectNominationPledgeCopy`'s `"section"` renderings:

```ts
      subtitleManyCauses: s.subtitleManyCauses(3),
      causeBackers: `${s.causeBackers(1)} ${s.causeBackers(4)}`,
```

- [ ] **Step 3: Run the register net**

Run: `npx jest --runTestsByPath lib/pledging/__tests__/copyRegister.test.ts components/nomination/__tests__/nominationPledgeCopyOrigin.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git rev-parse --abbrev-ref HEAD
git add lib/nomination/nominationPledgeCopy.ts
git commit -m "feat(nomination): copy for the pledges ledger"
```

---

### Task 5: The ledger island

**Files:**
- Create: `NOM/_components/sections/pledges/CauseLedger.tsx`
- Create: `NOM/_components/sections/pledges/pledges.module.css` (this task writes the ledger rules; Task 6 adds the rest)
- Test: `NOM/_components/sections/pledges/__tests__/CauseLedger.test.tsx`

**Interfaces:**
- Consumes: the Task 4 copy (passed in as props by Task 6).
- Produces: `CauseLedger({ label, footer, pauseLabel, playLabel, rows, intervalMs? })`; `interface CauseLedgerRow { id: string; head: ReactNode; detail: ReactNode }`. DOM hooks: root `[data-ledger]`, the list `[data-ledger-rows]`, each row `[data-ledger-row][data-open]`, the active line `[data-ledger-fill][data-state="idle|running|held|full"]`.

- [ ] **Step 1: Write the failing tests**

```tsx
// NOM/_components/sections/pledges/__tests__/CauseLedger.test.tsx
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { CauseLedger, type CauseLedgerRow } from "../CauseLedger";

// jsdom 26 has no PointerEvent, so fireEvent builds a plain Event and drops pointerType.
// This stand-in lets a test say "this was a finger".
beforeAll(() => {
  if (typeof window.PointerEvent === "undefined") {
    class PointerEventStandIn extends MouseEvent {
      pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? "mouse";
      }
    }
    Object.defineProperty(window, "PointerEvent", { configurable: true, writable: true, value: PointerEventStandIn });
  }
});

const rows: CauseLedgerRow[] = ["A", "B", "C"].map((n) => ({
  id: n,
  head: <span>{`Cause ${n}`}</span>,
  detail: <p>{`Detail ${n}`}</p>,
}));
const props = {
  label: "Where your pledge goes",
  footer: "Your pledge goes to the cause you pick.",
  pauseLabel: "Pause the list",
  playLabel: "Play the list",
  rows,
};
const heads = () => screen.getAllByRole("button", { name: /^Cause/ });
const openStates = () => heads().map((h) => h.getAttribute("aria-expanded"));
const fill = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-ledger-fill]")!;
const list = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-ledger-rows]")!;
const finishLine = (c: HTMLElement) => fireEvent.animationEnd(fill(c));

it("opens the first cause, and only the first", () => {
  render(<CauseLedger {...props} />);
  expect(openStates()).toEqual(["true", "false", "false"]);
});

it("opens the next cause when the line is full, and wraps after the last", () => {
  const { container } = render(<CauseLedger {...props} />);
  expect(fill(container).dataset.state).toBe("running");
  finishLine(container);
  expect(openStates()).toEqual(["false", "true", "false"]);
  finishLine(container);
  finishLine(container);
  expect(openStates()).toEqual(["true", "false", "false"]);
});

it("stops on a picked cause with its line full, until Play", () => {
  const { container } = render(<CauseLedger {...props} />);
  fireEvent.click(heads()[2]);
  expect(openStates()).toEqual(["false", "false", "true"]);
  expect(fill(container).dataset.state).toBe("full");
  finishLine(container);
  expect(openStates()[2]).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Play the list" }));
  expect(fill(container).dataset.state).toBe("running");
  finishLine(container);
  expect(openStates()).toEqual(["true", "false", "false"]);
});

it("holds while a mouse rests on the causes", () => {
  const { container } = render(<CauseLedger {...props} />);
  fireEvent.pointerEnter(list(container), { pointerType: "mouse" });
  expect(fill(container).dataset.state).toBe("held");
  fireEvent.pointerLeave(list(container), { pointerType: "mouse" });
  expect(fill(container).dataset.state).toBe("running");
});

it("ignores a finger passing over, holds while it presses, and lets go when a scroll cancels it", () => {
  const { container } = render(<CauseLedger {...props} />);
  fireEvent.pointerEnter(list(container), { pointerType: "touch" });
  expect(fill(container).dataset.state).toBe("running");
  fireEvent.pointerDown(list(container), { pointerType: "touch" });
  expect(fill(container).dataset.state).toBe("held");
  fireEvent.pointerCancel(list(container), { pointerType: "touch" });
  expect(fill(container).dataset.state).toBe("running");
  expect(openStates()[0]).toBe("true");
});

it("holds while keyboard focus is on a cause, without opening it", () => {
  const { container } = render(<CauseLedger {...props} />);
  act(() => heads()[1].focus());
  expect(fill(container).dataset.state).toBe("held");
  expect(openStates()[0]).toBe("true");
  act(() => heads()[1].blur());
  expect(fill(container).dataset.state).toBe("running");
});

it("Pause holds; Play plays even with the pointer and focus on the control", () => {
  const { container } = render(<CauseLedger {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Pause the list" }));
  expect(fill(container).dataset.state).toBe("held");
  const play = screen.getByRole("button", { name: "Play the list" });
  act(() => play.focus());
  fireEvent.pointerEnter(play, { pointerType: "mouse" });
  fireEvent.click(play);
  expect(fill(container).dataset.state).toBe("running");
  expect(screen.getByRole("button", { name: "Pause the list" })).toBeTruthy();
});

it("holds while the list is out of view", () => {
  let report: (entries: Array<{ isIntersecting: boolean }>) => void = () => {};
  const Original = window.IntersectionObserver;
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    constructor(callback: typeof report) {
      report = callback;
    }
    observe() {}
    disconnect() {}
  };
  try {
    const { container } = render(<CauseLedger {...props} />);
    act(() => report([{ isIntersecting: false }]));
    expect(fill(container).dataset.state).toBe("held");
    act(() => report([{ isIntersecting: true }]));
    expect(fill(container).dataset.state).toBe("running");
  } finally {
    window.IntersectionObserver = Original;
  }
});

it("never moves under reduced motion", () => {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query.includes("reduce"),
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  try {
    const { container } = render(<CauseLedger {...props} />);
    expect(fill(container).dataset.state).toBe("full");
    finishLine(container);
    expect(openStates()[0]).toBe("true");
    expect(screen.queryByRole("button", { name: /the list/ })).toBeNull();
  } finally {
    window.matchMedia = original;
  }
});

it("has no line, no pause and no buttons for one cause", () => {
  const { container } = render(<CauseLedger {...props} footer={null} rows={rows.slice(0, 1)} />);
  expect(container.querySelector("[data-ledger-fill]")).toBeNull();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  expect(screen.getByText("Detail A")).toBeTruthy();
});

it("renders still on the server", () => {
  const html = renderToString(<CauseLedger {...props} />);
  expect(html).toContain('data-state="idle"');
  expect(html).not.toContain('data-state="running"');
  expect(html).toContain('aria-expanded="true"');
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx jest --runTestsByPath "$N/_components/sections/pledges/__tests__/CauseLedger.test.tsx"`
Expected: FAIL (`Cannot find module '../CauseLedger'`).

- [ ] **Step 3: Write the island**

```tsx
// NOM/_components/sections/pledges/CauseLedger.tsx
"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Pause, Play } from "lucide-react";
import s from "./pledges.module.css";

/**
 * THE LEDGER'S MOTION (docs/superpowers/specs/2026-10-07-pledges-section-ledger-design.md, L2/L3).
 *
 * The row heads and details are server markup passed in; this island owns which row is open
 * and the line beside it.
 *
 * The line's CSS animation IS the timer: its `animationend` opens the next row, and a hold
 * pauses the animation (`animation-play-state`), so the line and the timer can never
 * disagree. In a hidden tab the animation simply waits; no state is committed by a callback
 * that might never come (g50).
 *
 * - Nothing moves in the server render or on hydration (g116): reduced motion is read through
 *   useSyncExternalStore, whose server snapshot is "not known yet".
 * - Holds: a mouse over the causes, focus inside them, a press on them, the list out of view
 *   (in view until an observer says otherwise, g258), and Pause. A finger passing over is not
 *   a hold. The pause control sits outside the held list, so Play always plays.
 * - A pick stops the rotation on that row, its line drawn full, until Play.
 * - Reduced motion: no rotation, the open row's line drawn full, no pause control.
 * - One row: no line, no pause, no buttons.
 */

export interface CauseLedgerRow {
  id: string;
  head: ReactNode;
  detail: ReactNode;
}

type Mode = "auto" | "paused" | "picked";
type LineState = "idle" | "running" | "held" | "full";
type Holds = { hover: boolean; focus: boolean; press: boolean };

const DEFAULT_INTERVAL_MS = 6500;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}
const readReducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia(REDUCED_MOTION).matches;
/** The server cannot know, and null keeps the server render and hydration still. */
const readReducedMotionOnServer = () => null;

/** Only a mouse hovers. A finger or a pen passing over is on its way somewhere else. */
const isHover = (event: ReactPointerEvent) => event.pointerType !== "touch" && event.pointerType !== "pen";

export function CauseLedger({
  label,
  footer,
  pauseLabel,
  playLabel,
  rows,
  intervalMs = DEFAULT_INTERVAL_MS,
}: {
  label: string;
  /** Shown under the rows when there is a choice to make. */
  footer: string | null;
  pauseLabel: string;
  playLabel: string;
  rows: CauseLedgerRow[];
  intervalMs?: number;
}) {
  const several = rows.length > 1;
  const reduced = useSyncExternalStore(subscribeReducedMotion, readReducedMotion, readReducedMotionOnServer);
  const motion = reduced === null ? "pending" : reduced ? "off" : "on";
  const [active, setActive] = useState(0);
  const [mode, setMode] = useState<Mode>("auto");
  const [inView, setInView] = useState(true);
  const [holds, setHolds] = useState<Holds>({ hover: false, focus: false, press: false });
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!several || !el || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [several]);

  const hold = (patch: Partial<Holds>) =>
    setHolds((current) => {
      const next = { ...current, ...patch };
      return next.hover === current.hover && next.focus === current.focus && next.press === current.press
        ? current
        : next;
    });

  const held = holds.hover || holds.focus || holds.press || !inView || mode === "paused";
  const line: LineState =
    motion === "off" || mode === "picked" ? "full" : motion === "pending" ? "idle" : held ? "held" : "running";

  const advance = () => {
    if (motion !== "on" || mode !== "auto") return;
    setActive((index) => (index + 1) % rows.length);
  };

  return (
    <div
      ref={root}
      data-ledger
      className={several ? s.ledger : `${s.ledger} ${s.single}`}
      style={{ ["--ledger-ms" as string]: `${intervalMs}ms` }}
    >
      <div className={s.ledgerHead}>
        <span className={s.ledgerLabel}>{label}</span>
        {several && motion === "on" ? (
          <button
            type="button"
            className={s.ledgerPause}
            aria-label={mode === "auto" ? pauseLabel : playLabel}
            onClick={() => setMode((current) => (current === "auto" ? "paused" : "auto"))}
          >
            {mode === "auto" ? (
              <Pause aria-hidden className={s.ledgerPauseIcon} />
            ) : (
              <Play aria-hidden className={s.ledgerPauseIcon} />
            )}
          </button>
        ) : null}
      </div>

      <ul
        data-ledger-rows
        className={s.rows}
        onPointerEnter={(event) => {
          if (isHover(event)) hold({ hover: true });
        }}
        onPointerLeave={(event) => hold(isHover(event) ? { hover: false, press: false } : { press: false })}
        onPointerDown={() => hold({ press: true })}
        onPointerUp={() => hold({ press: false })}
        onPointerCancel={() => hold({ press: false })}
        onFocus={() => hold({ focus: true })}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) hold({ focus: false });
        }}
      >
        {rows.map((row, index) => {
          const open = index === active;
          const detailId = `cause-${row.id}`;
          return (
            <li key={row.id} data-ledger-row data-open={open} className={s.row}>
              {several ? (
                <span className={s.line} aria-hidden>
                  {open ? <i data-ledger-fill data-state={line} className={s.fill} onAnimationEnd={advance} /> : null}
                </span>
              ) : null}
              {several ? (
                <button
                  type="button"
                  className={s.rowHead}
                  aria-expanded={open}
                  aria-controls={detailId}
                  onClick={() => {
                    setActive(index);
                    setMode("picked");
                  }}
                >
                  {row.head}
                </button>
              ) : (
                <div className={s.rowHead}>{row.head}</div>
              )}
              <div id={detailId} className={s.detail} data-open={open} inert={!open}>
                <div className={s.detailClip}>
                  <div className={s.detailIn}>{row.detail}</div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {footer ? <p className={s.ledgerFoot}>{footer}</p> : null}
    </div>
  );
}
```

- [ ] **Step 4: Write the ledger CSS** in `NOM/_components/sections/pledges/pledges.module.css` (Task 6 appends the section's other rules; the `--p-*` tokens are declared on `.shell` there and inherited):

```css
/*
 * The Pledges section (docs/superpowers/specs/2026-10-07-pledges-section-ledger-design.md).
 * Module classes, not inline utility strings: every server-rendered class string is paid twice
 * (HTML + RSC payload). Dark rules are :global(.dark) ancestors, never `@apply dark:` (g202).
 * The --p-* tokens are declared on .shell, further down.
 */

/* ── The ledger: a tray inset in the card, concentric with it ───────────── */
.ledger {
  --tray-r: 16px;
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 6px;
  border-radius: var(--tray-r);
  background: var(--p-tray);
  box-shadow: inset 0 0 0 1px var(--p-hair);
}
.ledgerHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 40px;
  padding: 4px 8px 6px 12px;
}
.ledgerLabel {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--p-muted);
}
.ledgerPause {
  position: relative;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 999px;
  color: var(--p-muted);
  box-shadow: inset 0 0 0 1px var(--p-hair-2);
  transition-property: color, background-color;
  transition-duration: 200ms;
}
.ledgerPause::before {
  content: "";
  position: absolute;
  inset: -6px;
}
.ledgerPause:hover {
  color: var(--p-ink);
  background: var(--p-raise);
}
.ledgerPause:focus-visible {
  outline: 2px solid var(--p-ink);
  outline-offset: 2px;
}
.ledgerPauseIcon {
  width: 12px;
  height: 12px;
}
.rows {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.row {
  position: relative;
  border-radius: calc(var(--tray-r) - 6px);
  transition-property: background-color, box-shadow;
  transition-duration: 350ms;
  transition-timing-function: cubic-bezier(0.2, 0, 0, 1);
}
.row[data-open="true"] {
  background: var(--p-raise);
  box-shadow: 0 0 0 1px var(--p-hair), 0 10px 24px -14px rgba(37, 22, 51, 0.28);
}
:global(.dark) .row[data-open="true"] {
  box-shadow: 0 0 0 1px var(--p-hair-2), 0 14px 30px -14px rgba(0, 0, 0, 0.7);
}
.row[data-open="false"]:hover {
  background: color-mix(in oklab, var(--p-raise) 50%, transparent);
}

/* The line: one per cause; it fills beside the open cause, then hands over. */
.line {
  position: absolute;
  top: 14px;
  bottom: 14px;
  left: 15px;
  width: 3px;
  overflow: hidden;
  border-radius: 3px;
  background: var(--p-hair-2);
}
.fill {
  position: absolute;
  inset: 0;
  background: var(--p-gold-line);
  transform: scaleY(0);
  transform-origin: top;
}
.fill[data-state="running"],
.fill[data-state="held"] {
  animation: ledgerFill var(--ledger-ms, 6500ms) linear forwards;
}
.fill[data-state="held"] {
  animation-play-state: paused;
}
.fill[data-state="full"] {
  transform: scaleY(1);
}
@keyframes ledgerFill {
  to {
    transform: scaleY(1);
  }
}

/* A row's head. The line sits in its left 34px; one cause has no line. */
.rowHead {
  display: block;
  width: 100%;
  padding: 13px 16px 13px 34px;
  border-radius: inherit;
  text-align: left;
}
.single .rowHead {
  padding-left: 16px;
}
button.rowHead {
  cursor: pointer;
}
button.rowHead:focus-visible {
  outline: 2px solid var(--p-ink);
  outline-offset: -2px;
}

/* The detail opens 0fr -> 1fr, so nothing is measured. Indented to the name column. */
.detail {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 550ms cubic-bezier(0.2, 0, 0, 1);
}
.detail[data-open="true"] {
  grid-template-rows: 1fr;
}
.detailClip {
  min-height: 0;
  overflow: hidden;
}
.detailIn {
  padding: 2px 16px 16px 90px;
  opacity: 0;
  transform: translateY(-4px);
  transition-property: opacity, transform;
  transition-duration: 300ms, 450ms;
  transition-timing-function: ease, cubic-bezier(0.2, 0, 0, 1);
}
.detail[data-open="true"] .detailIn {
  opacity: 1;
  transform: none;
  transition-delay: 120ms;
}
.single .detailIn {
  padding-left: 72px;
}
.ledgerFoot {
  margin: auto 0 0;
  padding: 12px 10px 4px;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--p-muted);
}

@container (min-width: 760px) {
  .ledger {
    --tray-r: 18px;
  }
}
@container (max-width: 759px) {
  .detailIn {
    padding-left: 34px;
    padding-right: 14px;
  }
  .single .detailIn {
    padding-left: 16px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .row,
  .detail,
  .detailIn {
    transition: none;
  }
}
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `npx jest --runTestsByPath "$N/_components/sections/pledges/__tests__/CauseLedger.test.tsx"`
Expected: PASS (11 tests).

- [ ] **Step 6: Commit**

```bash
git rev-parse --abbrev-ref HEAD
git add "$N/_components/sections/pledges/CauseLedger.tsx" "$N/_components/sections/pledges/pledges.module.css" "$N/_components/sections/pledges/__tests__/CauseLedger.test.tsx"
git commit -m "feat(nomination): the pledges ledger island with the filling line"
```

---

### Task 6: The section, recomposed

**Files:**
- Create: `NOM/_components/sections/pledges/causeParts.tsx`
- Create: `NOM/_components/sections/pledges/LatestPledges.tsx`
- Modify: `NOM/_components/sections/pledges/pledges.module.css` (append)
- Modify: `NOM/_components/sections/PledgesSection.tsx` (rewrite)
- Modify: `lib/nomination/nominationPledgeCopy.ts` (delete `joinBeneficiaryNames`, which this section was the only caller of)
- Delete: `NOM/_components/sections/pledges/RecentActivity.tsx`, `RecentActivity.module.css`, `BeneficiaryCard.tsx`, `BeneficiaryCard.module.css` (only `PledgesSection.tsx` imports them; checked 2026-10-07)
- Test: `NOM/_components/sections/__tests__/pledgesSection.test.tsx`

**Interfaces:**
- Consumes: `buildCauseRows`, `CauseRow` (Task 2); `CauseLedger` (Task 5); `BACKING_FILL_PLEDGE_HERO` (Task 3); the Task 4 copy; `model.data.pledgeTotalsByCause()`.
- Produces: `CauseHead({ row, speakerName, showName })`, `CauseDetail({ row })` (server); `LatestPledges({ entries, seeAllHref })`; `EmptyBoardActivity({ model })` (async server). DOM hooks `[data-activity-row]` on each latest row and `[data-cause-line]` on each line an open cause always carries.

- [ ] **Step 1: Write the failing tests**

```tsx
// NOM/_components/sections/__tests__/pledgesSection.test.tsx
import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("@/app/_shared/primitives/AvatarPhoto", () => ({ AvatarPhoto: () => null }));

import { PledgesSection } from "../PledgesSection";
import { EmptyBoardActivity } from "../pledges/LatestPledges";
import type { NominationPageModel } from "../../../_lib/pageModel";

const org = (id: string, name: string, position: number, extra: Record<string, unknown> = {}) => ({
  organization: { id, name, ein: "620646012", website_url: "https://x.test", display_description: `${name} mission.`, ...extra },
  assignment_id: null,
  set_by_role: "admin" as const,
  position,
  chosen_by: "dlogos" as const,
});
const causes = [
  org("a", "St. Jude Children's Research Hospital", 1),
  org("b", "Electronic Frontier Foundation", 2),
  org("c", "Khan Academy", 3, { ein: null, display_description: "" }),
];
const entry = (rank: number, name: string, cents: number, at: string) => ({
  rank, backer_id: `p${rank}`, display_name: name, avatar_url: null, total_amount_cents: cents, first_pledged_at: at, is_founder: rank === 1,
});

function model(over: { causes?: typeof causes; totals?: unknown; pledgingFails?: boolean } = {}) {
  const list = over.causes ?? causes;
  return {
    pledgeReady: true,
    nomineeName: "Michael Saylor",
    podcastName: "The Joe Rogan Experience",
    pagePath: "/podcasts/jre/guests/michael-saylor",
    searchParams: {},
    titleFor: () => null,
    subtitleFor: () => null,
    core: { pledgeStats: { total_amount_cents: "142500", pledge_count: "7", unique_backers: "7", private_backer_count: "2" } },
    data: {
      pledging: async () =>
        over.pledgingFails
          ? null
          : { board: [entry(1, "Maya Chen", 50000, "2026-10-01T10:00:00Z"), entry(2, "Dev Patel", 25000, "2026-10-03T10:00:00Z")] },
      beneficiary: async () => (list.length ? { ...list[0], beneficiaries: list } : null),
      pledgeTotalsByCause: async () =>
        "totals" in over ? over.totals : { a: { cents: 95000, backers: 4 }, b: { cents: 47500, backers: 3 } },
      comments: async () => ({ signatures: [] }),
      sections: async () => ({ signatures: [] }),
    },
  } as unknown as NominationPageModel;
}

it("drops the floating milestone and states each cause's own total", async () => {
  render((await PledgesSection({ model: model() }))!);
  expect(screen.queryByText(/Next milestone/)).toBeNull();
  expect(screen.queryByText(/to go/)).toBeNull();
  expect(screen.getByRole("button", { name: /St\. Jude.*\$950/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Electronic Frontier Foundation.*\$475/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Khan Academy.*Be the first/ })).toBeTruthy();
  expect(screen.getByText("Backers can pledge money to one of 3 causes to show their support for this dialogue.")).toBeTruthy();
});

it("lists the latest pledges newest first", async () => {
  const { container } = render((await PledgesSection({ model: model() }))!);
  const rows = [...container.querySelectorAll("[data-activity-row]")].map((li) => li.textContent);
  expect(rows[0]).toContain("Dev Patel");
  expect(rows[1]).toContain("Maya Chen");
});

it("never says Be the first when the per-cause read failed", async () => {
  render((await PledgesSection({ model: model({ totals: null }) }))!);
  expect(screen.queryByText("Be the first")).toBeNull();
  expect(screen.queryByText("$950")).toBeNull();
});

it("shows no cause amounts when the pledge read failed", async () => {
  render((await PledgesSection({ model: model({ pledgingFails: true }) }))!);
  expect(screen.queryByText("Be the first")).toBeNull();
  expect(screen.queryByText("$950")).toBeNull();
});

it("shows one cause with no amount, no line and no rotation", async () => {
  const { container } = render((await PledgesSection({ model: model({ causes: causes.slice(0, 1) }) }))!);
  expect(container.querySelector("[data-ledger-fill]")).toBeNull();
  expect(screen.queryByText("$950")).toBeNull();
});

it("keeps every line of an open cause, so the rotation never changes its height", async () => {
  const { container } = render((await PledgesSection({ model: model() }))!);
  // Khan Academy has no EIN and no mission: its detail must still carry every line.
  const khan = [...container.querySelectorAll("[data-ledger-row]")][2];
  expect(khan.querySelectorAll("[data-cause-line]")).toHaveLength(4);
});

it("wears the gold with its glow on the section's button", async () => {
  render((await PledgesSection({ model: model() }))!);
  expect(screen.getByRole("button", { name: /^Pledge$/ }).className).toContain("pledge-gold-glow");
});

it("before the first pledge, lists the newest public votes and comments, 3 at most", async () => {
  const empty = {
    data: {
      comments: async () => ({
        signatures: [
          { id: "s1", is_public: true, comment: "Make it happen", display_name: "Maya Chen", created_at: "2026-10-05T10:00:00Z" },
          { id: "s2", is_public: false, comment: "Private", display_name: "Hidden", created_at: "2026-10-06T10:00:00Z" },
        ],
      }),
      sections: async () => ({
        signatures: [
          { id: "s1", is_public: true, display_name: "Maya Chen", created_at: "2026-10-05T10:00:00Z" },
          { id: "s3", is_public: true, display_name: "Dev Patel", created_at: "2026-10-04T10:00:00Z" },
          { id: "s4", is_public: true, display_name: "Tom Becker", created_at: "2026-10-03T10:00:00Z" },
          { id: "s5", is_public: true, display_name: "Aisha Khan", created_at: "2026-10-01T10:00:00Z" },
        ],
      }),
    },
  } as unknown as NominationPageModel;
  const { container } = render((await EmptyBoardActivity({ model: empty }))!);
  const rows = [...container.querySelectorAll("[data-activity-row]")].map((li) => li.textContent ?? "");
  expect(rows).toHaveLength(3);
  expect(rows[0]).toContain("Maya Chen");
  expect(rows[0]).toContain("Make it happen");
  expect(rows[1]).toContain("Dev Patel voted");
  expect(rows.join(" ")).not.toContain("Hidden");
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx jest --runTestsByPath "$N/_components/sections/__tests__/pledgesSection.test.tsx"`
Expected: FAIL (`Cannot find module '../pledges/LatestPledges'`).

- [ ] **Step 3: Write the cause parts**

```tsx
// NOM/_components/sections/pledges/causeParts.tsx
import { ArrowUpRight, BadgeCheck } from "lucide-react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { formatCents } from "@/lib/pledging/shared";
import {
  formatOrganizationEin,
  organizationBackdropUrl,
  organizationDisplayName,
  organizationInitials,
  organizationLogoUrl,
} from "@/lib/pledging/organizationLogo";
import { NOMINATION_PLEDGE_SECTION_COPY as COPY, beneficiaryChosenByLabel } from "@/lib/nomination/nominationPledgeCopy";
import type { CauseRow } from "../../../_lib/pledgeCauses";
import s from "./pledges.module.css";

/**
 * A cause's row head and its detail, rendered on the server and handed to CauseLedger.
 * The head sits inside a <button>, so it is spans only (phrasing content).
 *
 * EVERY OPEN DETAIL HAS THE SAME HEIGHT, whatever the cause has: the media box is a fixed
 * ratio, the mission reserves 2 lines, and the meta line and both trust lines are always
 * there (empty when there is nothing to say). The rotation swaps which cause is open; if one
 * detail were shorter, the page would move under the reader. `data-cause-line` marks the four
 * lines so a test can hold this. (One cause has no meta line, but one cause never rotates.)
 */

function LogoMark({ name, url, large = false }: { name: string; url: string | null; large?: boolean }) {
  return (
    <span className={large ? `${s.logo} ${s.logoLarge}` : s.logo}>
      <span className={s.logoInitials} aria-hidden>
        {organizationInitials(name)}
      </span>
      {url ? <AvatarPhoto src={url} alt="" fill sizes={large ? "72px" : "42px"} loading="lazy" className={s.logoImg} /> : null}
    </span>
  );
}

export function CauseHead({
  row,
  speakerName,
  showName,
}: {
  row: CauseRow;
  speakerName?: string | null;
  showName?: string | null;
}) {
  const organization = row.beneficiary.organization;
  const name = organizationDisplayName(organization);
  const chosenBy = row.beneficiary.chosen_by ?? (row.beneficiary.set_by_role === "podcaster" ? "show" : "dlogos");
  return (
    <span className={s.head}>
      <LogoMark name={name} url={organizationLogoUrl(organization.image_url)} />
      <span className={s.headText}>
        <span className={s.causeName}>{name}</span>
        <span className={s.causeChosen}>{beneficiaryChosenByLabel(chosenBy, { speakerName, showName })}</span>
      </span>
      {row.amount.kind === "total" ? (
        <span className={s.causeAmount}>{formatCents(row.amount.cents)}</span>
      ) : row.amount.kind === "first" ? (
        <span className={s.causeFirst}>{COPY.causeFirst}</span>
      ) : null}
    </span>
  );
}

export function CauseDetail({ row }: { row: CauseRow }) {
  const organization = row.beneficiary.organization;
  const name = organizationDisplayName(organization);
  const backdrop = organizationBackdropUrl(organization);
  const mission = organization.display_description?.trim() || organization.long_description?.trim() || "";
  const ein = formatOrganizationEin(organization.ein);
  const registration = ein ? COPY.beneficiaryRegistration(ein) : null;
  const meta =
    row.amount.kind === "total"
      ? COPY.causeBackers(row.amount.backers)
      : row.amount.kind === "first"
        ? COPY.causeNoPledges
        : null;

  return (
    <div className={s.causeDetail}>
      <div className={s.media}>
        <span className={s.plate}>
          <LogoMark name={name} url={organizationLogoUrl(organization.image_url)} large />
        </span>
        {backdrop ? (
          <AvatarPhoto src={backdrop} alt="" fill sizes="(min-width: 768px) 360px, 90vw" loading="lazy" className={s.mediaImg} />
        ) : null}
      </div>
      <p data-cause-line className={s.mission} aria-hidden={mission ? undefined : true}>
        {mission}
      </p>
      {row.amount.kind === "hidden" ? null : (
        <p data-cause-line className={s.causeMeta} aria-hidden={meta ? undefined : true}>
          {meta}
        </p>
      )}
      <div className={s.trust}>
        <span data-cause-line className={s.trustLine} title={registration ?? undefined}>
          {registration ? (
            <>
              <BadgeCheck aria-hidden className={s.einIcon} />
              <span className={s.einText}>{registration}</span>
            </>
          ) : null}
        </span>
        <span data-cause-line className={s.trustLine}>
          {organization.website_url ? (
            <a href={organization.website_url} target="_blank" rel="noopener noreferrer" className={s.website}>
              {COPY.websiteLabel}
              <ArrowUpRight aria-hidden className={s.websiteIcon} />
            </a>
          ) : null}
        </span>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Write the still list**

```tsx
// NOM/_components/sections/pledges/LatestPledges.tsx
import NextLink from "next/link";
import { NOMINATION_PLEDGE_SECTION_COPY as COPY } from "@/lib/nomination/nominationPledgeCopy";
import { formatCents } from "@/lib/pledging/shared";
import { firstChar } from "@/utils/utils";
import type { NominationPledgeLeaderboardEntry } from "@/interfaces/nominationPledgeLeaderboard";
import type { NominationPageModel } from "../../../_lib/pageModel";
import { HexagonVoterAvatar } from "@/app/_shared/primitives/avatars";
import { TimeAgoDisplay } from "../../islands/TimeAgo";
import s from "./pledges.module.css";

/**
 * "Latest pledges": a still list of the 3 newest backers. It replaced the scrolling
 * "Recent activity" crawl (spec L6): the ledger is the one thing in the section that moves.
 * Before the first pledge the same list shows the nomination's own public votes and comments,
 * with the crawl's data rules (public and named only; a comment's signature appears once, as
 * its comment), so the money column is never empty paper.
 */

const LIST_ROWS = 3;

interface Item {
  id: string;
  name: string;
  avatarUrl: string | null;
  verb: string | null;
  amountLabel: string | null;
  comment: string | null;
  at: string;
}

const byNewest = (a: Item, b: Item) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0);

function ActivityList({ label, items, seeAllHref }: { label: string; items: Item[]; seeAllHref?: string }) {
  if (items.length === 0) return null;
  return (
    <div className={s.latest}>
      <div className={s.latestHead}>
        <span className={s.latestLabel}>{label}</span>
        {seeAllHref ? (
          <NextLink prefetch={false} href={seeAllHref} className={s.seeAll}>
            {COPY.seeAllBackers}
          </NextLink>
        ) : null}
      </div>
      <ul className={s.latestList}>
        {items.map((item) => (
          <li key={item.id} data-activity-row className={s.latestRow}>
            <HexagonVoterAvatar src={item.avatarUrl} initials={firstChar(item.name).toUpperCase() || "?"} size="xs" />
            <span className={s.latestText}>
              <span className={s.latestName}>{item.name}</span>
              {item.verb ? <> {item.verb}</> : null}
              {item.amountLabel ? (
                <>
                  {" "}
                  <span className={s.latestAmount}>{item.amountLabel}</span>
                </>
              ) : null}
              {item.comment ? <span className={s.latestComment}>{` “${item.comment}”`}</span> : null}
            </span>
            <TimeAgoDisplay timestamp={item.at} className={s.latestTime} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LatestPledges({ entries, seeAllHref }: { entries: NominationPledgeLeaderboardEntry[]; seeAllHref: string }) {
  const items: Item[] = entries
    .map((entry) => ({
      id: `pledge-${entry.backer_id ?? entry.rank}`,
      name: entry.display_name,
      avatarUrl: entry.avatar_url,
      verb: COPY.recentPledgeVerb,
      amountLabel: formatCents(entry.total_amount_cents),
      comment: null,
      at: entry.first_pledged_at,
    }))
    .sort(byNewest)
    .slice(0, LIST_ROWS);
  return <ActivityList label={COPY.latestPledgesLabel} items={items} seeAllHref={seeAllHref} />;
}

function signerName(signature: any): string {
  return signature.display_name?.trim() || `${signature.first_name ?? ""} ${signature.last_name ?? ""}`.trim();
}

/** Before the first pledge: the nomination's own public votes and comments, newest first. */
export async function EmptyBoardActivity({ model }: { model: NominationPageModel }) {
  const [comments, sections] = await Promise.all([model.data.comments(), model.data.sections()]);
  const items: Item[] = [];
  const quoted = new Set<string>();
  for (const signature of comments.signatures as any[]) {
    const comment = signature.comment?.trim();
    const name = signerName(signature);
    if (!comment) continue;
    quoted.add(signature.id);
    if (!signature.is_public || !name) continue;
    items.push({ id: `said-${signature.id}`, name, avatarUrl: signature.signer?.avatar_url ?? null, verb: null, amountLabel: null, comment, at: signature.created_at });
  }
  for (const signature of (sections?.signatures ?? []) as any[]) {
    const name = signerName(signature);
    if (!signature.is_public || quoted.has(signature.id) || !name) continue;
    items.push({ id: `voted-${signature.id}`, name, avatarUrl: signature.signer?.avatar_url ?? null, verb: COPY.recentVoteVerb, amountLabel: null, comment: null, at: signature.created_at });
  }
  return <ActivityList label={COPY.recentActivityLabel} items={items.sort(byNewest).slice(0, LIST_ROWS)} />;
}
```

- [ ] **Step 5: Rewrite `NOM/_components/sections/PledgesSection.tsx`**

```tsx
import { Suspense } from "react";
import { ChevronDown, HandHeart, Lock } from "lucide-react";
import { formatCents } from "@/lib/pledging/shared";
import { toPledgeLeaderboard, type PledgeLeaderboardRow } from "@/lib/pledging/leaderboard";
import { HOW_PLEDGING_WORKS, PLEDGE_CHARGE_CONDITION_SHORT, PLEDGE_NOT_DEDUCTIBLE_SENTENCE } from "@/lib/pledging/copy";
import { organizationDisplayName } from "@/lib/pledging/organizationLogo";
import { BACKING_FILL_PLEDGE_HERO } from "@/lib/nomination/backingButtonFill";
import { NOMINATION_PLEDGE_SECTION_COPY as COPY } from "@/lib/nomination/nominationPledgeCopy";
import type { PublicBeneficiaryListResponse } from "@/interfaces/pledge";
import type { SectionProps } from "../../_lib/sectionTypes";
import { buildCauseRows } from "../../_lib/pledgeCauses";
import { hrefWith } from "@/app/_shared/lib/urlState";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { nominate } from "../primitives/delegated";
import { FanStack, type Fan } from "@/app/_shared/primitives/FanStack";
import { CauseLedger } from "./pledges/CauseLedger";
import { CauseDetail, CauseHead } from "./pledges/causeParts";
import { EmptyBoardActivity, LatestPledges } from "./pledges/LatestPledges";
import s from "./pledges/pledges.module.css";

/**
 * The Pledges section: the ledger (docs/superpowers/specs/2026-10-07-pledges-section-ledger-design.md).
 *
 * Money on the left (the total, the backers, the latest pledges, the gold button); the causes
 * on the right as rows, each with its own pledged total, one open at a time with a line that
 * fills beside it. The card is a container, so its layout follows its own width (two columns
 * from 760px), not the viewport. The goal rail and "Next milestone" are gone: the sign card
 * beside this section carries the goal (spec L4).
 */

const EMPTY_STATS = { total_amount_cents: 0, pledge_count: 0, unique_backers: 0, private_backer_count: 0 };

export async function PledgesSection({ model }: SectionProps) {
  if (!model.pledgeReady) return null;

  const [pledging, beneficiary, totals] = await Promise.all([
    model.data.pledging(),
    model.data.beneficiary(),
    model.data.pledgeTotalsByCause(),
  ]);

  // bigints arrive as strings.
  const statsRow = model.core.pledgeStats as Record<string, number | string | null> | null;
  const stats = statsRow
    ? {
        total_amount_cents: Number(statsRow.total_amount_cents ?? 0),
        pledge_count: Number(statsRow.pledge_count ?? 0),
        unique_backers: Number(statsRow.unique_backers ?? 0),
        private_backer_count: Number(statsRow.private_backer_count ?? 0),
      }
    : EMPTY_STATS;
  // The loader returns null when the pledging read failed.
  const isError = pledging === null;
  const board = toPledgeLeaderboard((pledging?.board ?? []) as PledgeLeaderboardRow[]);
  const privateBackerCount = Math.max(0, stats.private_backer_count);
  const allBackersPrivate = stats.unique_backers > 0 && privateBackerCount >= stats.unique_backers;
  const hasBackers = stats.unique_backers > 0;

  const fans: Fan[] = [
    ...board.entries.map((entry) => ({
      id: entry.backer_id ?? `${entry.rank}-${entry.first_pledged_at}`,
      name: entry.display_name,
      imageUrl: entry.avatar_url,
      amountCents: entry.total_amount_cents,
    })),
    ...Array.from({ length: privateBackerCount }, (_, index) => ({ id: `private-${index}`, name: "", isPrivate: true })),
  ];

  const cause = beneficiary as PublicBeneficiaryListResponse | null;
  // Every cause the fan can pick, primary first. An older payload without the list is one.
  const causes = cause ? (cause.beneficiaries?.length ? cause.beneficiaries : [cause]) : [];
  // A failed pledge read shows no money anywhere, so the causes show none either.
  const rows = buildCauseRows(causes, isError ? null : totals);
  const subtitle =
    model.subtitleFor("pledges") ||
    (causes.length > 1
      ? COPY.subtitleManyCauses(causes.length)
      : causes.length === 1
        ? COPY.subtitleWithBeneficiary(organizationDisplayName(causes[0].organization))
        : COPY.subtitle);
  const seeAllHref = hrefWith(model, "supporters", { tab: "pledging" });
  const total = formatCents(stats.total_amount_cents);

  return (
    <SectionShell title={model.titleFor("pledges") || COPY.title} subtitle={subtitle} intrinsicSize="auto 760px">
      <div className={s.shell}>
        <div className={rows.length ? s.card : `${s.card} ${s.cardSolo}`}>
          <div className={s.top}>
            {isError ? (
              <p className={s.readFailed}>{COPY.readFailed}</p>
            ) : hasBackers ? (
              <>
                <p className={s.total}>
                  <span className={s.currency}>{total.slice(0, 1)}</span>
                  {total.slice(1)}
                </p>
                <div className={s.backers}>
                  <FanStack
                    fans={fans}
                    size={38}
                    max={7}
                    totalCount={stats.unique_backers}
                    gapColor="var(--pledge-surface)"
                    ariaLabel={COPY.backerStackLabel}
                  />
                  <p className={s.backersText}>
                    {COPY.pledgedByLead} <span className={s.strong}>{COPY.backerCountLabel(stats.unique_backers)}</span>
                    {privateBackerCount > 0 ? (
                      <>
                        {", "}
                        {COPY.privateBackerTail(privateBackerCount)}
                      </>
                    ) : null}
                  </p>
                </div>
              </>
            ) : (
              <>
                <p className={s.emptyHeadline}>{COPY.emptyHeadline}</p>
                <p className={s.emptyLead}>{COPY.emptyLead(model.nomineeName || "this guest")}</p>
              </>
            )}
          </div>

          {rows.length ? (
            <div className={s.ledgerCol}>
              <CauseLedger
                label={COPY.ledgerLabel}
                footer={rows.length > 1 ? COPY.beneficiaryPickLead : null}
                pauseLabel={COPY.ledgerPause}
                playLabel={COPY.ledgerPlay}
                rows={rows.map((row) => ({
                  id: row.id,
                  head: <CauseHead row={row} speakerName={model.nomineeName} showName={model.podcastName} />,
                  detail: <CauseDetail row={row} />,
                }))}
              />
            </div>
          ) : null}

          <div className={s.cta}>
            <button type="button" {...nominate("pledge")} className={`${s.pledgeButton} ${BACKING_FILL_PLEDGE_HERO}`}>
              <HandHeart aria-hidden className={s.pledgeIcon} />
              {COPY.cta}
            </button>
            <p className={s.chargeNote}>
              <Lock aria-hidden className={s.chargeIcon} />
              <span>{PLEDGE_CHARGE_CONDITION_SHORT}</span>
            </p>
            <details className={s.how}>
              <summary className={s.howSummary}>
                {COPY.disclosureToggle}
                <ChevronDown aria-hidden className={s.howChevron} />
              </summary>
              <div className={s.howBody}>
                <ul className={s.howList}>
                  {HOW_PLEDGING_WORKS.map((line) => (
                    <li key={line} className={s.howItem}>
                      <span aria-hidden className={s.howBullet}>
                        &bull;
                      </span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
                <p className={s.howNote}>{PLEDGE_NOT_DEDUCTIBLE_SENTENCE}</p>
              </div>
            </details>
          </div>

          <div className={s.latestCol}>
            {isError ? null : hasBackers ? (
              board.entries.length ? (
                <LatestPledges entries={board.entries} seeAllHref={seeAllHref} />
              ) : allBackersPrivate ? (
                <p className={s.allPrivate}>{COPY.allPrivate(stats.unique_backers)}</p>
              ) : null
            ) : (
              <Suspense fallback={null}>
                <EmptyBoardActivity model={model} />
              </Suspense>
            )}
          </div>
        </div>
      </div>
    </SectionShell>
  );
}
```

- [ ] **Step 6: Append the section CSS** to `pledges.module.css`:

```css
/* ── Tokens: the delphi set, light then dark ─────────────────────────────── */
.shell {
  container-type: inline-size;
  --p-surface: #fffdf9;
  --p-tray: #f6efe5;
  --p-raise: #ffffff;
  --p-ink: #251633;
  --p-muted: #6f677e;
  --p-hair: rgba(52, 34, 73, 0.1);
  --p-hair-2: rgba(52, 34, 73, 0.15);
  --p-gold-ink: #7a5c22;
  --p-gold-line: #e2a634;
  --p-img-outline: rgba(0, 0, 0, 0.1);
  --pledge-surface: var(--p-surface);
}
:global(.dark) .shell {
  --p-surface: #171122;
  --p-tray: #1f1830;
  --p-raise: #2a2140;
  --p-ink: #f6f2fb;
  --p-muted: #a89dba;
  --p-hair: rgba(255, 255, 255, 0.08);
  --p-hair-2: rgba(255, 255, 255, 0.14);
  --p-gold-ink: #ecc777;
  --p-gold-line: #ffcc5f;
  --p-img-outline: rgba(255, 255, 255, 0.1);
}

/* ── The card: one column, two from 760px of its own width ───────────────── */
.card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: "top" "ledger" "cta" "latest";
  overflow: hidden;
  border-radius: 24px;
  background: var(--p-surface);
  box-shadow: 0 0 0 1px var(--p-hair), 0 1px 2px rgba(37, 22, 51, 0.05), 0 16px 40px -14px rgba(37, 22, 51, 0.14);
}
:global(.dark) .card {
  box-shadow: 0 0 0 1px var(--p-hair), 0 22px 50px -18px rgba(0, 0, 0, 0.7);
}
.top {
  grid-area: top;
  padding: 26px 22px 0;
}
.ledgerCol {
  grid-area: ledger;
  padding: 18px 8px 0;
}
.cta {
  grid-area: cta;
  padding: 22px 22px 0;
}
.latestCol {
  grid-area: latest;
  padding: 24px 22px;
}
@container (min-width: 760px) {
  .card {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas: "top ledger" "latest ledger" "cta ledger";
    grid-template-rows: auto auto 1fr;
    border-radius: 28px;
  }
  .cardSolo {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "top" "latest" "cta";
  }
  .top {
    padding: 42px 36px 0 44px;
  }
  .ledgerCol {
    padding: 10px;
  }
  .latestCol {
    padding: 30px 36px 0 44px;
  }
  .cta {
    align-self: end;
    padding: 28px 36px 36px 44px;
  }
}

/* ── The money ──────────────────────────────────────────────────────────── */
.total {
  margin: 0;
  font: 700 clamp(56px, 19cqi, 80px) / 0.9 var(--font-author, "Author"), sans-serif;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
  color: var(--p-ink);
}
@container (min-width: 760px) {
  .total {
    font-size: clamp(72px, 11cqi, 104px);
  }
}
.currency {
  margin-right: 0.07em;
  font-size: 0.5em;
  font-weight: 600;
  letter-spacing: 0;
  vertical-align: 0.62em;
  color: var(--p-muted);
}
.backers {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 14px;
  margin-top: 20px;
}
.backersText {
  margin: 0;
  font-size: 14.5px;
  color: var(--p-muted);
}
.strong {
  font-weight: 600;
  color: var(--p-ink);
  font-variant-numeric: tabular-nums;
}
.emptyHeadline {
  margin: 0;
  font: 700 30px/1.15 var(--font-author, "Author"), sans-serif;
  letter-spacing: -0.02em;
  color: var(--p-ink);
  text-wrap: balance;
}
.emptyLead {
  margin: 8px 0 0;
  max-width: 40ch;
  font-size: 14.5px;
  line-height: 1.55;
  color: var(--p-muted);
}
.readFailed,
.allPrivate {
  margin: 0;
  font-size: 13.5px;
  color: var(--p-muted);
}

/* ── Latest pledges ─────────────────────────────────────────────────────── */
.latestHead {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
}
.latestLabel {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--p-ink);
}
.seeAll {
  font-size: 13px;
  font-weight: 600;
  text-underline-offset: 3px;
  @apply text-dld-violet hover:underline;
}
.latestList {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}
.latestRow {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 7px 0;
  font-size: 14px;
  color: var(--p-muted);
}
.latestText {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.latestName,
.latestAmount {
  font-weight: 600;
  color: var(--p-ink);
}
.latestAmount {
  font-variant-numeric: tabular-nums;
}
.latestTime {
  flex: none;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--p-muted);
}

/* ── The button and what sits under it ──────────────────────────────────── */
.pledgeButton {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: 100%;
  min-height: 58px;
  padding: 0 28px;
  border-radius: 999px;
  font-size: 17px;
  font-weight: 650;
  letter-spacing: -0.01em;
}
.pledgeButton[data-pending="true"] {
  opacity: 0.5;
}
.pledgeButton:focus-visible {
  outline: 2px solid var(--p-ink);
  outline-offset: 3px;
}
.pledgeIcon {
  position: relative;
  z-index: 2;
  width: 20px;
  height: 20px;
}
.chargeNote {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  max-width: 44ch;
  margin: 14px 0 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--p-muted);
}
.chargeIcon {
  flex: none;
  width: 14px;
  height: 14px;
  margin-top: 2px;
  color: var(--p-gold-ink);
}
.how {
  margin-top: 8px;
}
.howSummary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 0;
  cursor: pointer;
  list-style: none;
  font-size: 13px;
  font-weight: 600;
  color: var(--p-muted);
  transition: color 300ms;
}
.howSummary::-webkit-details-marker {
  display: none;
}
.howSummary:hover {
  color: var(--p-ink);
}
.howChevron {
  width: 13px;
  height: 13px;
  transition: transform 300ms;
}
.how[open] .howChevron {
  transform: rotate(180deg);
}
.howBody {
  margin-top: 10px;
  padding-top: 12px;
  box-shadow: 0 -1px 0 var(--p-hair);
}
.howList {
  display: grid;
  gap: 8px;
  max-width: 46ch;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  line-height: 1.55;
  color: var(--p-muted);
}
.howItem {
  display: flex;
  gap: 8px;
}
.howBullet {
  color: var(--p-gold-ink);
}
.howNote {
  max-width: 46ch;
  margin: 12px 0 0;
  font-size: 13px;
  line-height: 1.55;
  color: var(--p-muted);
}

/* ── A cause: head and detail ───────────────────────────────────────────── */
.head {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
}
.headText {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.causeName {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  font-size: 15px;
  font-weight: 650;
  line-height: 1.25;
  color: var(--p-ink);
  text-wrap: balance;
}
.causeChosen {
  overflow: hidden;
  font-size: 12.5px;
  color: var(--p-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.causeAmount {
  font: 700 22px/1 var(--font-author, "Author"), sans-serif;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--p-ink);
}
.causeFirst {
  font-size: 14px;
  font-weight: 650;
  white-space: nowrap;
  color: var(--p-gold-ink);
}
.logo {
  position: relative;
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  overflow: hidden;
  border-radius: 999px;
  background: #ffffff;
  box-shadow: 0 0 0 1px var(--p-hair-2);
}
.logoLarge {
  width: 72px;
  height: 72px;
  box-shadow: 0 0 0 1px var(--p-hair-2), 0 10px 22px -10px rgba(37, 22, 51, 0.4);
}
.logoInitials {
  font: 700 13px/1 var(--font-author, "Author"), sans-serif;
  letter-spacing: 0.04em;
  color: #947845;
}
.logoLarge .logoInitials {
  font-size: 20px;
}
.logoImg {
  object-fit: contain;
  padding: 5px;
  background: #ffffff;
}
.logoLarge .logoImg {
  padding: 9px;
}
.media {
  position: relative;
  overflow: hidden;
  aspect-ratio: 2 / 1;
  border-radius: 10px;
}
.media::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: inset 0 0 0 1px var(--p-img-outline);
  pointer-events: none;
}
.plate {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: radial-gradient(120% 90% at 50% 0%, #fbe7b8 0%, #f3dcc0 45%, #ead8c6 100%);
}
:global(.dark) .plate {
  background: radial-gradient(120% 90% at 50% 0%, #3b2d57 0%, #261d3a 55%, #1b1429 100%);
}
.mediaImg {
  object-fit: cover;
}
.mission {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  min-height: 3em;
  margin: 12px 0 0;
  font-size: 14.5px;
  line-height: 1.5;
  color: var(--p-muted);
  text-wrap: pretty;
}
.causeMeta {
  min-height: 1.5em;
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--p-muted);
}
.trust {
  display: grid;
  gap: 4px;
  margin-top: 12px;
  padding-top: 12px;
  font-size: 12px;
  line-height: 18px;
  color: var(--p-muted);
  box-shadow: 0 -1px 0 var(--p-hair);
}
.trustLine {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  min-height: 18px;
}
.einIcon {
  flex: none;
  width: 14px;
  height: 14px;
  color: var(--p-gold-ink);
}
.einText {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.website {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
  color: var(--p-muted);
}
.website:hover {
  color: var(--p-ink);
}
.websiteIcon {
  width: 12px;
  height: 12px;
}
```

- [ ] **Step 7: Delete the replaced files and the dead helper**

```bash
git rm "$N/_components/sections/pledges/RecentActivity.tsx" "$N/_components/sections/pledges/RecentActivity.module.css" "$N/_components/sections/pledges/BeneficiaryCard.tsx" "$N/_components/sections/pledges/BeneficiaryCard.module.css"
git grep -n "joinBeneficiaryNames"
```
Expected: the grep lists only its definition in `lib/nomination/nominationPledgeCopy.ts`. Delete that function and its doc comment.

- [ ] **Step 8: Run the section tests and their neighbours**

Run: `npx jest --runTestsByPath "$N/_components/sections/__tests__/pledgesSection.test.tsx" "$N/_components/sections/pledges/__tests__/CauseLedger.test.tsx" lib/pledging/__tests__/copyRegister.test.ts`
Expected: PASS (8 + 11 + the register net).

- [ ] **Step 9: Commit**

```bash
git rev-parse --abbrev-ref HEAD
git add "$N/_components/sections/PledgesSection.tsx" "$N/_components/sections/pledges/causeParts.tsx" "$N/_components/sections/pledges/LatestPledges.tsx" "$N/_components/sections/pledges/pledges.module.css" "$N/_components/sections/__tests__/pledgesSection.test.tsx" lib/nomination/nominationPledgeCopy.ts
git commit -m "feat(nomination): the Pledges section becomes the ledger"
```

---

### Task 7: Key Catalysts as a swipe rail on phones

**Files:**
- Modify: `NOM/_components/sections/CatalystsSection.tsx` (`MOBILE_PAGE`, the grid wrapper, the card root, the Rally wrapper, the header comment)
- Modify: `NOM/_components/sections/catalysts/catalysts.module.css` (append)
- Test: `NOM/_components/sections/__tests__/catalystsRail.test.tsx`

**Interfaces:**
- Consumes: `loadCatalysts(podcastId, nomineeId, podcastSlug, nomineeSlug, limit)` (unchanged).
- Produces: phone page size `MOBILE_RAIL_PAGE = 12`; DOM hooks `[data-catalyst-rail]`, `[data-catalyst-card]`.

- [ ] **Step 1: Write the failing test**

```tsx
// NOM/_components/sections/__tests__/catalystsRail.test.tsx
import React from "react";
import { render } from "@testing-library/react";

const loadCatalysts = jest.fn();
jest.mock("../../../_lib/loaders/catalysts", () => ({ loadCatalysts: (...a: unknown[]) => loadCatalysts(...a) }));
jest.mock("@/app/_shared/primitives/AvatarPhoto", () => ({ AvatarPhoto: () => null }));

import { CatalystsBody } from "../CatalystsSection";
import type { NominationPageModel } from "../../../_lib/pageModel";

const model = (isMobile: boolean) =>
  ({
    isMobile,
    nomineeIdentifier: "michael-saylor-62a357",
    shareUrl: "https://dlogos.xyz/x",
    pagePath: "/podcasts/jre/guests/michael-saylor-62a357",
    searchParams: {},
    core: { podcast: { id: "pod", slug: "jre" }, resolvedNominee: { id: "nom", slug: "michael-saylor-62a357", x_handle: "@saylor" } },
  }) as unknown as NominationPageModel;
const catalyst = (i: number) => ({
  id: `c${i}`, name: `Person ${i}`, image_url: null, descriptor: "Host", comment: "Why.", social_links: [], supported: false, rally_count: 0,
});

beforeEach(() => loadCatalysts.mockReset());

it("reads up to 12 catalysts for a phone and lays them in one rail", async () => {
  loadCatalysts.mockResolvedValue({ catalysts: Array.from({ length: 8 }, (_, i) => catalyst(i)), total: 8 });
  const { container } = render((await CatalystsBody({ model: model(true), page: 1 }))!);
  expect(loadCatalysts.mock.calls[0][4]).toBe(12);
  expect(container.querySelectorAll("[data-catalyst-rail] [data-catalyst-card]")).toHaveLength(8);
  expect(container.textContent).not.toMatch(/Show more/);
});

it("keeps the desktop page of 6", async () => {
  loadCatalysts.mockResolvedValue({ catalysts: Array.from({ length: 6 }, (_, i) => catalyst(i)), total: 9 });
  await CatalystsBody({ model: model(false), page: 1 });
  expect(loadCatalysts.mock.calls[0][4]).toBe(6);
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest --runTestsByPath "$N/_components/sections/__tests__/catalystsRail.test.tsx"`
Expected: FAIL (the phone limit is 3; no rail hook).

- [ ] **Step 3: Change `CatalystsSection.tsx`**

Replace `const MOBILE_PAGE = 3;` with

```ts
/** A phone reads up to 12 at once: they sit in one swipe rail, so the page does not grow. */
const MOBILE_RAIL_PAGE = 12;
```
and in `CatalystsBody` use `const pageSize = model.isMobile ? MOBILE_RAIL_PAGE : DESKTOP_PAGE;`. Replace the grid wrapper `<div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-5">…</div>` with

```tsx
        <div className={styles.railWrap}>
          <div data-catalyst-rail className={styles.rail}>
            {catalysts.map((catalyst) => (
              <CatalystCard
                key={catalyst.id}
                catalyst={catalyst}
                podcastId={podcast.id}
                nomineeIdentifier={model.nomineeIdentifier}
                guestXHandle={resolvedNominee.x_handle ?? null}
                nominationUrl={model.shareUrl}
              />
            ))}
          </div>
          <div className={styles.railBar} aria-hidden>
            <span className={styles.railThumb} />
          </div>
        </div>
```
In `CatalystCard`, change the root to `<div data-catalyst-card className={cn("group", styles.card)}>` and the Rally wrapper `<div className="mt-3 w-full">` to `<div className={styles.rallyWrap}>`. In the header comment, replace the Paging bullet's first sentence with: "Paging: a phone reads up to 12 into one swipe rail (Show more only past 12); from md the grid pages by 6."

- [ ] **Step 4: Append to `catalysts.module.css`**

```css
/* ── The rail (below 768px) and the grid ────────────────────────────────────
 * Phones get one swipe rail: a card and the edge of the next. The rail bleeds to the
 * screen edge (the page gutter is 24px, Grid's px-6) and carries matching scroll-padding,
 * or snap-settle eats the padding (g112). The position bar runs on a CSS scroll timeline
 * and only exists where that is supported. From 768px it is the old 3-column grid.
 */
.railWrap {
  timeline-scope: --catalyst-rail;
}
.rail {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
}
.rallyWrap {
  width: 100%;
  padding-top: 12px;
}
.railBar {
  display: none;
}
@media (max-width: 767px) {
  .rail {
    display: flex;
    gap: 12px;
    margin: 0 -24px;
    padding: 6px 24px 18px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory;
    scroll-padding-inline: 24px;
    scrollbar-width: none;
    scroll-timeline: --catalyst-rail x;
  }
  .rail::-webkit-scrollbar {
    display: none;
  }
  .rail > .card {
    flex: 0 0 82%;
    scroll-snap-align: start;
    padding: 22px 18px 18px;
    border-radius: 22px;
    background: #fffdf9;
    box-shadow: 0 0 0 1px rgba(52, 34, 73, 0.1), 0 12px 28px -18px rgba(37, 22, 51, 0.35);
  }
  :global(.dark) .rail > .card {
    background: #171122;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.08), 0 14px 30px -18px rgba(0, 0, 0, 0.7);
  }
  .rail > .card:hover {
    background: #fffdf9;
  }
  :global(.dark) .rail > .card:hover {
    background: #171122;
  }
  /* Rally sits on the card's floor, so a rail of uneven cards lines up. */
  .rallyWrap {
    margin-top: auto;
  }
}
@supports (animation-timeline: scroll()) {
  @media (max-width: 767px) {
    .railBar {
      display: block;
      width: 96px;
      height: 3px;
      margin: 2px auto 0;
      overflow: hidden;
      border-radius: 3px;
      background: rgba(52, 34, 73, 0.15);
    }
    :global(.dark) .railBar {
      background: rgba(255, 255, 255, 0.14);
    }
    .railThumb {
      display: block;
      width: 30%;
      height: 100%;
      border-radius: 3px;
      background: rgba(37, 22, 51, 0.55);
      animation: railThumb linear both;
      animation-timeline: --catalyst-rail;
    }
    :global(.dark) .railThumb {
      background: rgba(255, 255, 255, 0.6);
    }
  }
}
@keyframes railThumb {
  from {
    transform: translateX(0);
  }
  to {
    transform: translateX(233%);
  }
}
```

- [ ] **Step 5: Run the tests**

Run: `npx jest --runTestsByPath "$N/_components/sections/__tests__/catalystsRail.test.tsx" "$N/_components/sections/__tests__/championedByRow.test.tsx"`
Expected: PASS (2 + 3).

- [ ] **Step 6: Commit**

```bash
git rev-parse --abbrev-ref HEAD
git add "$N/_components/sections/CatalystsSection.tsx" "$N/_components/sections/catalysts/catalysts.module.css" "$N/_components/sections/__tests__/catalystsRail.test.tsx"
git commit -m "feat(nomination): Key Catalysts swipe on phones"
```

---

### Task 8: Seed the demo showcase

One nomination, Sam Altman on the Lex Fridman Podcast, with 3 causes, pledges and Key Catalysts, so the ledger and the phone rail can be reviewed with zero backend. Lex becomes the only pledge-enabled demo show, so the pages the demo full-flow walks (JRE × Carmack, Acquired × Jensen) do not change.

**Files:**
- Modify: `mocks/demo/fixtures/ids.ts` (3 organization ids)
- Create: `mocks/demo/fixtures/pledgeShowcase.ts`
- Modify: `mocks/demo/fixtures/nominationSignatures.ts` (Altman on Lex, family 0204)
- Modify: `mocks/demo/fixtures/podcasts.ts` (Lex `page_config`)
- Modify: `mocks/demo/fixtures/index.ts` (`nomination_catalysts`)
- Modify: `mocks/demo/supabase/rpcs/beneficiary.ts`, `pledging.ts`, `nominationPage.ts` (and their comments, which say demo mode has no pledges)
- Test: `mocks/demo/__tests__/pledgeShowcase.test.ts`

**Interfaces:**
- Produces: `isPledgeShowcase(podcastId, nomineeId)`, `pledgeShowcaseBeneficiary()`, `pledgeShowcaseBoard()`, `pledgeShowcaseStats()`, `pledgeShowcaseTotalsByCause(podcastId, nomineeId)`, `pledgeShowcaseCatalysts`. Review URL: `/podcasts/lex-fridman-podcast/guests/sam-altman-d3a002`.

- [ ] **Step 1: Write the failing test**

```ts
// mocks/demo/__tests__/pledgeShowcase.test.ts
import { IDS } from "../fixtures/ids";
import { nominationSignatures } from "../fixtures/nominationSignatures";
import {
  pledgeShowcaseBoard,
  pledgeShowcaseCatalysts,
  pledgeShowcaseStats,
  pledgeShowcaseTotalsByCause,
} from "../fixtures/pledgeShowcase";

it("adds up: the causes' totals equal the headline, 7 backers, 2 private", () => {
  const stats = pledgeShowcaseStats();
  const byCause = pledgeShowcaseTotalsByCause(IDS.podcastLexFridman, IDS.profAltman);
  expect(stats).toEqual({ total_amount_cents: 142500, pledge_count: 7, unique_backers: 7, private_backer_count: 2 });
  expect(byCause.reduce((sum, row) => sum + row.total_amount_cents, 0)).toBe(142500);
  expect(byCause.map((row) => row.organization_id)).not.toContain(IDS.orgKhanAcademy);
});

it("shows only named backers on the board, ranked by amount", () => {
  const board = pledgeShowcaseBoard();
  expect(board).toHaveLength(5);
  expect(board.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
  expect(board[0].display_name).toBe("Maya Chen");
});

it("every backer voted on the nomination first", () => {
  const voters = new Set(
    nominationSignatures
      .filter((row) => row.podcast_id === IDS.podcastLexFridman && row.nominee_profile_id === IDS.profAltman)
      .map((row) => row.signer_id),
  );
  for (const row of pledgeShowcaseBoard()) expect(voters.has(row.backer_id)).toBe(true);
});

it("answers nothing for every other nomination", () => {
  expect(pledgeShowcaseTotalsByCause(IDS.podcastJre, IDS.profAltman)).toEqual([]);
  expect(pledgeShowcaseTotalsByCause(IDS.podcastJre, IDS.profCarmack)).toEqual([]);
});

it("seeds enough catalysts for the phone rail to scroll", () => {
  expect(pledgeShowcaseCatalysts.length).toBeGreaterThanOrEqual(5);
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx jest mocks/demo/__tests__/pledgeShowcase.test.ts`
Expected: FAIL (`Cannot find module '../fixtures/pledgeShowcase'`).

- [ ] **Step 3: Add the ids** to `IDS` in `mocks/demo/fixtures/ids.ts`, after `podcastHostJreRogan`:

```ts
  // verified organizations: the pledge showcase's three causes (10xx)
  orgStJude: "d3000000-0000-4000-8000-000000001001",
  orgEff: "d3000000-0000-4000-8000-000000001002",
  orgKhanAcademy: "d3000000-0000-4000-8000-000000001003",
```
(`…0901` is `podcastHostJreRogan`. The `seqId` families used below, 1101 and 1102, are free: `grep -rhoE "seqId\([0-9]+" mocks/demo | sort -u` lists 301 to 903.)

- [ ] **Step 4: Write the showcase fixture**

```ts
// mocks/demo/fixtures/pledgeShowcase.ts
import type { Row } from "../store";
import { IDS, seqId } from "./ids";

/**
 * ONE NOMINATION WITH PLEDGES, so the Pledges ledger can be seen with zero backend
 * (docs/superpowers/specs/2026-10-07-pledges-section-ledger-design.md, Seeding).
 *
 * Sam Altman on the Lex Fridman Podcast, the only pledge-enabled demo show, so the pages the
 * demo full-flow walks (JRE, Acquired) are unchanged. 3 causes: St. Jude (4 backers), EFF (3),
 * Khan Academy (none, so it reads "Be the first"); 7 backers, 2 private; $1,425 in all. Every
 * backer also voted (nominationSignatures.ts, family 0204), the way the pledge flow requires.
 * Demo mode still cannot SAVE a pledge (pledge_saving_enabled is off); these are read-only
 * figures. Logos and photos are empty on purpose: demo mode never reaches a real host, and
 * initials on a logo plate are a designed state worth reviewing. The nomination also carries
 * Key Catalysts so the phone swipe rail can be reviewed; their links are on example.org.
 */

const POSITION = [IDS.orgStJude, IDS.orgEff, IDS.orgKhanAcademy];

const ORGS: Record<string, { name: string; ein: string; website: string; mission: string; chosenBy: string }> = {
  [IDS.orgStJude]: {
    name: "St. Jude Children's Research Hospital",
    ein: "620646012",
    website: "https://www.stjude.org",
    mission: "Finding cures. Saving children.",
    chosenBy: "dlogos",
  },
  [IDS.orgEff]: {
    name: "Electronic Frontier Foundation",
    ein: "043091431",
    website: "https://www.eff.org",
    mission: "We defend your civil liberties in a digital world.",
    chosenBy: "speaker",
  },
  [IDS.orgKhanAcademy]: {
    name: "Khan Academy",
    ein: "261544963",
    website: "https://www.khanacademy.org",
    mission: "Working to make a free, world-class education available for anyone, anywhere.",
    chosenBy: "show",
  },
};

interface Pledge {
  backer: string;
  name: string;
  cents: number;
  org: string;
  isPublic: boolean;
  at: string;
}

const PLEDGES: Pledge[] = [
  { backer: IDS.voterMaya, name: "Maya Chen", cents: 50000, org: IDS.orgStJude, isPublic: true, at: "2026-10-01T15:10:00Z" },
  { backer: IDS.voterDev, name: "Dev Patel", cents: 25000, org: IDS.orgEff, isPublic: true, at: "2026-10-02T09:40:00Z" },
  { backer: IDS.voterSofia, name: "Sofia R.", cents: 25000, org: IDS.orgStJude, isPublic: true, at: "2026-10-03T18:05:00Z" },
  { backer: IDS.voterTom, name: "Tom Becker", cents: 7500, org: IDS.orgEff, isPublic: true, at: "2026-10-04T12:20:00Z" },
  { backer: IDS.voterAisha, name: "Aisha Khan", cents: 10000, org: IDS.orgStJude, isPublic: true, at: "2026-10-05T08:55:00Z" },
  { backer: IDS.voterLiam, name: "", cents: 15000, org: IDS.orgEff, isPublic: false, at: "2026-10-05T21:30:00Z" },
  { backer: IDS.voterNina, name: "", cents: 10000, org: IDS.orgStJude, isPublic: false, at: "2026-10-06T10:15:00Z" },
];

export function isPledgeShowcase(podcastId: unknown, nomineeId: unknown): boolean {
  return podcastId === IDS.podcastLexFridman && nomineeId === IDS.profAltman;
}

/** The get_nomination_page_beneficiary payload: the primary at the top level, all 3 in `beneficiaries`. */
export function pledgeShowcaseBeneficiary() {
  const beneficiaries = POSITION.map((id, index) => {
    const org = ORGS[id];
    return {
      organization: {
        id,
        name: org.name,
        display_name: null,
        ein: org.ein,
        website_url: org.website,
        display_description: org.mission,
        long_description: null,
        social_links: [],
        image_url: null,
        backdrop_image_url: null,
      },
      assignment_id: seqId(1101, index + 1),
      set_by_role: "admin",
      position: index + 1,
      chosen_by: org.chosenBy,
    };
  });
  return { ...beneficiaries[0], beneficiaries };
}

/** Leaderboard rows (get_nomination_pledge_leaderboard's shape): named backers only, amount descending. */
export function pledgeShowcaseBoard() {
  const founder = [...PLEDGES].sort((a, b) => a.at.localeCompare(b.at))[0];
  return PLEDGES.filter((p) => p.isPublic)
    .sort((a, b) => b.cents - a.cents || a.at.localeCompare(b.at))
    .map((p, index) => ({
      rank: index + 1,
      backer_id: p.backer,
      display_name: p.name,
      avatar_url: null,
      total_amount_cents: p.cents,
      first_pledged_at: p.at,
      is_founder: p.backer === founder.backer,
    }));
}

/** get_nomination_page_core's pledge_stats. */
export function pledgeShowcaseStats() {
  return {
    total_amount_cents: PLEDGES.reduce((sum, p) => sum + p.cents, 0),
    pledge_count: PLEDGES.length,
    unique_backers: new Set(PLEDGES.map((p) => p.backer)).size,
    private_backer_count: PLEDGES.filter((p) => !p.isPublic).length,
  };
}

/** get_public_nomination_pledge_totals_by_cause, for the showcase and nothing else. */
export function pledgeShowcaseTotalsByCause(podcastId: string, nomineeId: string) {
  if (!isPledgeShowcase(podcastId, nomineeId)) return [];
  const rows = new Map<string, { total_amount_cents: number; backers: Set<string> }>();
  for (const p of PLEDGES) {
    const row = rows.get(p.org) ?? { total_amount_cents: 0, backers: new Set<string>() };
    row.total_amount_cents += p.cents;
    row.backers.add(p.backer);
    rows.set(p.org, row);
  }
  return [...rows].map(([organization_id, row]) => ({
    organization_id,
    total_amount_cents: row.total_amount_cents,
    unique_backers: row.backers.size,
  }));
}

/** nomination_catalysts rows for the showcase (no photos; initials). */
export const pledgeShowcaseCatalysts: Row[] = [
  { name: "Priya Raman", descriptor: "AI safety researcher", comment: "She has asked the questions about alignment that this conversation needs." },
  { name: "Marcus Hale", descriptor: "Tech policy writer", comment: "Covers the regulation debate from both sides and reads widely." },
  { name: "Lena Ortiz", descriptor: "Open-source maintainer", comment: "A voice for the builders who use these models every day." },
  { name: "Owen Brooks", descriptor: "Science podcaster", comment: "His audience overlaps heavily with Lex's and listens to long episodes." },
  { name: "Hana Sato", descriptor: "Economist", comment: "Writes about what AI does to work, which is the part fans keep asking about." },
].map((c, index) => ({
  id: seqId(1102, index + 1),
  podcast_id: IDS.podcastLexFridman,
  nominee_profile_id: IDS.profAltman,
  catalyst_profile_id: null,
  name: c.name,
  image_url: null,
  social_url: null,
  social_links: [{ platform: "website", url: `https://example.org/${c.name.toLowerCase().replace(/\s+/g, "-")}` }],
  descriptor: c.descriptor,
  comment: c.comment,
  supported: false,
  support_proof_url: null,
  display_order: index,
  created_at: "2026-09-21T10:00:00Z",
}));
```

- [ ] **Step 5: Add the votes** in `mocks/demo/fixtures/nominationSignatures.ts`, before the export:

```ts
// Altman on the Lex Fridman Podcast: the pledge showcase (fixtures/pledgeShowcase.ts). Every
// backer there voted here first, the way the pledge flow requires (family 0204).
const altmanOnLex: Row[] = (
  [
    { n: 1, signerId: IDS.voterMaya, first: "Maya", last: "Chen", comment: "The best person to explain where this is all going.", createdAt: "2026-09-20T14:00:00Z" },
    { n: 2, signerId: IDS.voterDev, first: "Dev", last: "Patel", createdAt: "2026-09-22T09:15:00Z" },
    { n: 3, signerId: IDS.voterSofia, first: "Sofia", last: "Reyes", display: "Sofia R.", createdAt: "2026-09-24T18:30:00Z" },
    { n: 4, signerId: IDS.voterTom, first: "Tom", last: "Becker", createdAt: "2026-09-26T12:05:00Z" },
    { n: 5, signerId: IDS.voterAisha, first: "Aisha", last: "Khan", comment: "Three hours on safety and nothing else.", createdAt: "2026-09-28T08:45:00Z" },
    { n: 6, signerId: IDS.voterLiam, first: "Liam", last: "OBrien", createdAt: "2026-09-30T20:10:00Z" },
    { n: 7, signerId: IDS.voterNina, first: "Nina", last: "Petrova", isPublic: false, createdAt: "2026-10-02T10:40:00Z" },
    { n: 8, signerId: null, first: "Rachel", last: "Kim", createdAt: "2026-10-03T16:20:00Z" },
  ] as SigSpec[]
).map((s) => sig(IDS.podcastLexFridman, IDS.profAltman, "@sama", 204, s));
```
and change the export to `export const nominationSignatures: Row[] = [...carmack, ...altman, ...jensen, ...altmanOnLex];`.

- [ ] **Step 6: Turn pledges on for Lex** in `mocks/demo/fixtures/podcasts.ts`: on the `IDS.podcastLexFridman` row, replace `page_config: null,` with

```ts
    // The only pledge-enabled demo show: the pledge showcase lives here (fixtures/pledgeShowcase.ts).
    page_config: { pledge_enabled: true },
```

- [ ] **Step 7: Seed the catalysts** in `mocks/demo/fixtures/index.ts`: import `{ pledgeShowcaseCatalysts } from "./pledgeShowcase"`, remove `nomination_catalysts: [],` from the "Known-and-empty" block, and add `nomination_catalysts: pledgeShowcaseCatalysts, // the pledge showcase's Key Catalysts` beside `nomination_signatures`.

- [ ] **Step 8: Use the showcase in the handlers**

`mocks/demo/supabase/rpcs/beneficiary.ts` (replace the handler; update the header comment to name the showcase as the one configured nomination):

```ts
import type { DemoStore } from "../../store";
import type { RpcHandler } from "./registry";
import { eq } from "./helpers";
import { isPledgeShowcase, pledgeShowcaseBeneficiary } from "../../fixtures/pledgeShowcase";

export const getNominationPageBeneficiary: RpcHandler = (store: DemoStore, rawArgs) => {
  const args = rawArgs as Record<string, unknown>;
  const podcast = store.table("podcasts").find((p) => eq(p.slug, args.p_podcast_slug));
  const nominee = store.table("profiles").find((p) => eq(p.slug, args.p_nominee_slug));
  return podcast && nominee && isPledgeShowcase(podcast.id, nominee.id) ? pledgeShowcaseBeneficiary() : null;
};
```

`mocks/demo/supabase/rpcs/pledging.ts`: import `{ isPledgeShowcase, pledgeShowcaseBoard, pledgeShowcaseTotalsByCause } from "../../fixtures/pledgeShowcase"`; in `getNominationPagePledging` replace the last return's `board: [],` with

```ts
    board: pledgeEnabled && nominee && isPledgeShowcase(podcast.id, nominee.id) ? pledgeShowcaseBoard() : [],
```
replace the Task 2 handler with

```ts
export const getPublicNominationPledgeTotalsByCause: RpcHandler = (_store, rawArgs) => {
  const args = rawArgs as Args;
  return pledgeShowcaseTotalsByCause(String(args.p_podcast_id ?? ""), String(args.p_nominee_profile_id ?? ""));
};
```
and update the file header and that handler's comment to say the showcase nomination is the one with pledges.

`mocks/demo/supabase/rpcs/nominationPage.ts`: import `{ isPledgeShowcase, pledgeShowcaseStats } from "../../fixtures/pledgeShowcase"` and replace `pledge_stats: null,` with

```ts
    pledge_stats: pledgeEnabled && isPledgeShowcase(podcast.id, nominee.id) ? pledgeShowcaseStats() : null,
```

- [ ] **Step 9: Run the demo suites**

Run: `npx jest mocks/demo`
Expected: PASS (coverage, the showcase test, and the rest).

- [ ] **Step 10: Commit**

```bash
git rev-parse --abbrev-ref HEAD
git add mocks/demo/fixtures/ids.ts mocks/demo/fixtures/pledgeShowcase.ts mocks/demo/fixtures/nominationSignatures.ts mocks/demo/fixtures/podcasts.ts mocks/demo/fixtures/index.ts mocks/demo/supabase/rpcs/beneficiary.ts mocks/demo/supabase/rpcs/pledging.ts mocks/demo/supabase/rpcs/nominationPage.ts mocks/demo/__tests__/pledgeShowcase.test.ts
git commit -m "feat(demo): a nomination with 3 causes, pledges and catalysts, for the Pledges ledger"
```

---

### Task 9: Docs, gates, the browser, the PR

**Files:**
- Modify: `docs/features/pledging/architecture.md` (new section after "Pledge flow improvements")
- Modify: `docs/tech-debt.md` (two entries)
- Modify: `docs/superpowers/specs/2026-10-07-pledges-section-ledger-design.md` (Status: built)

- [ ] **Step 1: Architecture section.** Add "## Pledges section: the ledger (2026-10-07)" to `docs/features/pledging/architecture.md` with: the design pillars (money left, causes as rows with their own totals, the filling line as the one moving thing); the files (the spec's Components table, condensed); the per-cause read (the function, the shared predicate, the no-cause rule, a failed read means no amounts); the gold (one material, `.pledge-gold`, the glow only on the section's button); the trade-offs (cause figures can sum below the headline, because pledges with no cause count only in the headline; the legacy Pages `NominationPledgesSection` keeps the old design); and this diagram:

```mermaid
flowchart LR
  core[get_nomination_page_core\npledge_stats] --> total[Headline total]
  ben[get_nomination_page_beneficiary\nup to 3 causes] --> rows[buildCauseRows]
  byCause[get_public_nomination_pledge_totals_by_cause\nper recipient_organization_id] --> rows
  board[get_nomination_page_pledging\nboard] --> latest[Latest pledges]
  board -. read failed .-> rows
  rows -->|total / first / unknown / hidden| ledger[CauseLedger island\nopen row + filling line]
```

- [ ] **Step 2: Tech-debt entries** in `docs/tech-debt.md` (2026-10-07): (a) the legacy Pages `components/nomination/NominationPledgesSection.tsx` still renders the milestone design and is now the only reader of `nextGoalLine`, `goalRemaining`, `goalRailLabel` and `beneficiaryForLead`; (b) a per-cause "Pledge to this cause" link needs the pledge step to accept a pre-picked cause, owed once PR B lands.

- [ ] **Step 3: Gates** (`SP` is the session scratchpad)

```bash
npx tsc --noEmit -p .
git diff --name-only --diff-filter=d origin/develop... -- '*.ts' '*.tsx' > "$SP/changed.txt"
./node_modules/.bin/eslint $(cat "$SP/changed.txt"); echo "eslint exit $?"
npx jest --maxWorkers=2
NEXT_DIST_DIR=.next-ledger npx next build
```
Expected: tsc 0 errors; eslint 0 errors (read the exit code, g213); jest failures only the known baseline set, compared by name against the same run on `origin/develop`; the build exits 0 and its CSS guard reports 0 dropped classes. If the build rewrote `tsconfig.json` or `next-env.d.ts`, restore them; `rm -rf .next-ledger` before any further jest run (g150).

- [ ] **Step 4: The browser, demo build** (node 22)

```bash
DEMO_MODE=1 NEXT_PUBLIC_DEMO_MODE=1 NEXT_DIST_DIR=.next-ledger-demo npx next build
DEMO_MODE=1 NEXT_PUBLIC_DEMO_MODE=1 DEMO_STRICT=1 NEXT_DIST_DIR=.next-ledger-demo npx next start -p 3291
```
Playwright on `http://localhost:3291/podcasts/lex-fridman-podcast/guests/sam-altman-d3a002`, at 1440×900 and 390×844, signed out (light) and signed in through the demo's own "Continue with X" (as `mocks/demo/verify/full-flow.mjs` does), then `localStorage.theme = "dark"` and reload (dark needs the server-verified session, g137/g170). Dismiss the first-visit welcome modal with Escape and assert no `[role=dialog]` remains. Check, and read every screenshot before reporting:
- zero page errors; no horizontal overflow, measured on text runs as well as element boxes (g257);
- no "Next milestone" text; 3 cause buttons named with "$950", "$475" and "Be the first";
- the open row's line reaches `data-state="running"`, and after 6.5 s the next row is open;
- the ledger's height is the same (±1px) with each of the 3 rows open;
- hovering the causes holds the line (`data-state="held"`); Pause then Play runs it again;
- the Pledge button's computed `background-image` contains `linear-gradient`, and in dark its `box-shadow` carries the glow;
- at 390: the catalyst rail scrolls sideways, cards snap to the 24px gutter, the page does not scroll sideways, and the position bar's thumb moves when the rail scrolls.

Then run `node mocks/demo/verify/full-flow.mjs` against the same server: it must pass unchanged.

- [ ] **Step 5: The browser, staging data, read-only.** A plain local build reads staging through `.env.local` (GETs only). Open `/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-62a357` with the `site-access=granted` cookie at 1440 and 390. Staging has no per-cause function until the PR merges, so this is L5's failure path, live: the section renders, causes show no amounts, the server logs `pledge totals by cause failed` once, and the real catalysts sit in the phone rail.

- [ ] **Step 6: Commit the docs, push, check CI** (push only with the user's go-ahead)

```bash
git rev-parse --abbrev-ref HEAD
git add docs/features/pledging/architecture.md docs/tech-debt.md docs/superpowers/specs/2026-10-07-pledges-section-ledger-design.md docs/superpowers/plans/2026-10-07-pledges-section-ledger.md
git commit -m "docs(pledging): the Pledges ledger"
git push origin feature/pledge-flow-improvements
gh pr view 2443 --json statusCheckRollup
```
Then run the pgTAP file on the PR's Supabase preview branch: `PGTAP_DB_URL` is the pooler URL from `supabase branches get feature/pledge-flow-improvements --project-ref nlwezarmekvpiyifvudk --experimental -o json`, written to a umask-077 scratch file and never printed (g35), then `scripts/run-pgtap.sh supabase/tests/database/pledging/nomination_pledge_totals_by_cause.test.sql`.

---

### Task 10 (after merge): seed testnet

- [ ] On testnet, Admin → Pledges → Beneficiaries for Saylor × JRE: slot 2 = EFF (Chosen by Michael Saylor), slot 3 = Khan Academy (Chosen by The Joe Rogan Experience). Through the app, never SQL.
- [ ] One test-card pledge (4242 4242 4242 4242) to EFF from a test account through the real flow, so two causes show real totals and the third reads "Be the first".
- [ ] Screenshot the section on testnet at 1440 and 390, light and dark, and post them on the PR.
