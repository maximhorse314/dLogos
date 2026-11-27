import { CAMPAIGN_VOICES, COPY } from "../content";
import { RALLY, VOTE_SHARE, campaignResult, caseLine } from "../campaign";

describe("the campaign example's arithmetic", () => {
  const [founder, research] = CAMPAIGN_VOICES;

  it("follows the one assumption the panel states", () => {
    expect(COPY.campaign.rallyAssumption).toContain(`1 in ${Math.round(1 / VOTE_SHARE)}`);
    expect(campaignResult(1000, 2000, []).rallied).toBe(Math.round(2000 * VOTE_SHARE));
  });

  it("adds the rally and the voices to the nomination's votes, and nothing else", () => {
    const result = campaignResult(1284, 2000, [founder, research]);
    expect(result.voiceVotes).toBe(founder.votes + research.votes);
    expect(result.added).toBe(result.rallied + result.voiceVotes);
    expect(result.votes).toBe(1284 + result.added);
  });

  it("needs a voice for a strong case: rallying alone tops out at 70%", () => {
    expect(campaignResult(0, RALLY.max, []).pct).toBe(70);
    expect(campaignResult(0, RALLY.max, [founder]).ready).toBe(true);
  });

  it("starts the slider on a weak case with a line to match", () => {
    const start = campaignResult(1284, RALLY.initial, []);
    expect(start.ready).toBe(false);
    expect(caseLine(start.pct)).toBe(COPY.campaign.lines.start);
    expect(caseLine(100)).toBe(COPY.campaign.lines.ready);
  });

  it("never counts negative reach", () => {
    expect(campaignResult(10, -500, []).rallied).toBe(0);
  });
});
