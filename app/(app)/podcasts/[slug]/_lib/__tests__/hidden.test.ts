/** @jest-environment node */
// The podcast page's pledge summary with a hidden nomination (`page_config.hidden`): the board and live
// statements return the show's money rows and its hidden pairs (`services/podcasts` `page.ts`), and
// `pledgeSummaryOf` takes the hidden pair out. The Drizzle reads leave it out in SQL elsewhere
// (services/__tests__/pglite/hiddenNominations.pglite.ts); parity: podcastOracle.pglite.ts.
jest.mock("next/cache", () => ({ cacheLife: jest.fn() }));
jest.mock("@/db/client", () => ({ getDb: jest.fn(async () => "db") }));

import { pledgeSummaryOf } from "../loaders/bundles";

// (pod-1, top) is hidden; (pod-1, decoy) is not; the show-level group (no nominee) never counts.
const HIDDEN = [{ podcastId: "pod-1", podcastSlug: "the-show", nomineeProfileId: "top", nomineeSlug: "top-person" }];

it("the pledge summary: no money on the hidden pair or the show-level group", () => {
  const rows = [
    { podcast_id: "pod-1", nominee_profile_id: "top", nominee_slug: "top-person", total_amount_cents: 5000, backer_count: 2 },
    { podcast_id: "pod-1", nominee_profile_id: "decoy", nominee_slug: "decoy", total_amount_cents: 1200, backer_count: 1 },
    { podcast_id: "pod-1", nominee_profile_id: null, nominee_slug: null, total_amount_cents: 9900, backer_count: 3 },
  ];
  expect(pledgeSummaryOf(rows, HIDDEN)).toEqual({ totalAmountCents: 1200, nominationCount: 1 });
});

it("a show with no countable pledges has no line", () => {
  expect(pledgeSummaryOf([], [])).toBeNull();
  expect(pledgeSummaryOf([{ podcast_id: "pod-1", nominee_profile_id: "top", nominee_slug: null, total_amount_cents: 500, backer_count: 1 }], HIDDEN)).toBeNull();
});
