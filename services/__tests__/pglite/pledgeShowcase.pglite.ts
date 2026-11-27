// The demo's pledge showcase through the Drizzle pledge reads, on the demo PGlite (the database
// demo mode serves): the table loads, the section, the stats and the causes agree. `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { IDS } from "@/mocks/demo/fixtures/ids";
import { pledgeShowcaseStats } from "@/mocks/demo/fixtures/pledgeShowcase";
import { findBeneficiariesBySlug, getNominationPagePledging, getPledgeTotalsByCause, getPublicPledgeStats } from "@/services/pledges";

const pair = { podcastSlug: "lex-fridman-podcast", nomineeSlug: "sam-altman-d3a002" };

test("the causes: three, in position order, with names, EINs and who chose them", async () => {
  const causes = await findBeneficiariesBySlug(await getDemoDb(), pair);
  assert.ok(causes);
  assert.deepEqual(
    causes.map((b) => [b.organization_name_snapshot, b.organization_ein_snapshot, b.position, b.chosen_by]),
    [
      ["St. Jude Children's Research Hospital", "620646012", 1, "dlogos"],
      ["Electronic Frontier Foundation", "043091431", 2, "speaker"],
      ["Khan Academy", "261544963", 3, "show"],
    ],
  );
});

test("the stats match the showcase's figures; another nomination has none", async () => {
  const db = await getDemoDb();
  assert.deepEqual(await getPublicPledgeStats(db, { podcastId: IDS.podcastLexFridman, nomineeProfileId: IDS.profAltman }), pledgeShowcaseStats());
  assert.deepEqual(await getPublicPledgeStats(db, { podcastId: IDS.podcastJre, nomineeProfileId: IDS.profCarmack }), {
    total_amount_cents: 0,
    pledge_count: 0,
    unique_backers: 0,
    private_backer_count: 0,
  });
});

test("the board names only the public backers, largest first, and the causes add up", async () => {
  const db = await getDemoDb();
  const { pledge_enabled, board } = await getNominationPagePledging(db, { ...pair, limit: 10 });
  assert.equal(pledge_enabled, true);
  assert.equal(board.length, 5);
  assert.equal(board[0].total_amount_cents, 50000);
  assert.equal(board[0].is_founder, true);
  const byCause = await getPledgeTotalsByCause(db, { podcastId: IDS.podcastLexFridman, nomineeProfileId: IDS.profAltman });
  assert.equal(byCause.reduce((sum, row) => sum + row.total_amount_cents, 0), pledgeShowcaseStats().total_amount_cents);
});
