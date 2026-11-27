import { IDS } from "../fixtures/ids";
import { nominationSignatures } from "../fixtures/nominationSignatures";
import {
  pledgeShowcaseBeneficiaries,
  pledgeShowcaseBoard,
  pledgeShowcaseCatalysts,
  pledgeShowcaseOrganizations,
  pledgeShowcasePledges,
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

it("its rows agree with its figures: every pledge saved and live, on its cause's own assignment", () => {
  const stats = pledgeShowcaseStats();
  expect(pledgeShowcasePledges.reduce((sum, row) => sum + Number(row.total_amount_cents), 0)).toBe(stats.total_amount_cents);
  expect(pledgeShowcasePledges.filter((row) => row.is_public === false)).toHaveLength(stats.private_backer_count);
  for (const row of pledgeShowcasePledges) {
    expect([row.status, row.conditional_status]).toEqual(["confirmed", "active"]);
    expect(Number(row.earmark_cents) + Number(row.fee_cents)).toBe(row.total_amount_cents);
    const assignment = pledgeShowcaseBeneficiaries.find((b) => b.id === row.beneficiary_assignment_id);
    expect(assignment?.organization_id).toBe(row.recipient_organization_id);
  }
  expect(pledgeShowcaseOrganizations.map((o) => o.id)).toEqual(pledgeShowcaseBeneficiaries.map((b) => b.organization_id));
});
