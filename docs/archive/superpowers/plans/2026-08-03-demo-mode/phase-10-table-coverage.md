# Phase 10: Build-enforce `.from()` table coverage

Status: Done. Foundation for the blind-spot cleanup: the coverage test enforced
`.rpc()` coverage but NOT `.from("table")` reads, so an un-fixtured table returned
`[]`+warn in loose mode (looked like an empty section, not a bug) and was invisible to
CI. This closes that - the same discipline rpcs already have, now for tables.

## What changed

- `mocks/demo/__tests__/scanRpcs.ts`: added `scanFromLiterals` alongside `scanRpcLiterals`
  (shared walk). It captures the receiver before `.from(` and drops non-DB calls:
  `client.storage.from("bucket")` (same-line via receiver, multi-line via a 60-char
  lookback for a trailing `.storage`) and `Array/Buffer/Object/Set/Map.from`. Hyphenated
  storage buckets ("seo-images", "share-cards") never matched anyway (`[\w]+` stops at `-`).
- `mocks/demo/__tests__/coverage.test.ts`: new "demo table coverage" describe - every
  `.from("table")` must be in FIXTURES (real rows or known-empty) or
  `OUT_OF_DEMO_SCOPE.tables`, else the build fails naming the file + fix.
- `OUT_OF_DEMO_SCOPE.tables`: ledgered the 55 used-but-unseeded tables, bucketed with
  reasons (deprecated, storage bucket, admin/ops, blog[p13], episodes[p12], milestone
  tweets, deeper campaign[p15], pledges[p15], legacy petitions, org verification,
  social/misc). Later phases MOVE tables from here into FIXTURES as each surface lands.

## Verification

71 demo tests (was 69, +2 table-coverage). Dry-run PROVEN: a scratch
`.from("totally_new_demo_table")` failed the suite naming the file + fix; removal went
green. tsc clean (pre-existing V3SectionNav aside). Pure discipline - no runtime behavior
change (loose mode still warns; strict still throws; the ledger just makes the set
explicit and CI-checked).

## Why this first

It converts every remaining blind spot from silent-empty to build-visible, and turns the
rest of the cleanup into a mechanical "move table from ledger to fixtures" per surface -
the test tells you exactly what's left.
