import { isPledgeReady } from "../pledgeReady";

/**
 * When the nomination page shows ANY pledging (the Pledges section, the rail's Pledge
 * button, the nav chip, the Champion Hub tile). A nomination with no cause cannot take a
 * pledge, and neither can one while saving is switched off, so it shows none of it rather
 * than a flow that ends in "not accepting pledges" or "Pledging is paused" (Brian, 2026-10-08).
 */
const READY = {
  hostname: "dlogos.xyz",
  pledgeEnabled: true,
  podcastId: "p1",
  nomineeProfileId: "n1",
  hasPledgeCause: true,
  savingEnabled: true,
};

describe("isPledgeReady", () => {
  it("is ready when the host, the show switch, the pair and a cause all hold", () => {
    expect(isPledgeReady(READY)).toBe(true);
  });

  it("is not ready without a cause", () => {
    expect(isPledgeReady({ ...READY, hasPledgeCause: false })).toBe(false);
  });

  it("is not ready while saving is switched off, since every press would be refused", () => {
    expect(isPledgeReady({ ...READY, savingEnabled: false })).toBe(false);
  });

  it("is not ready when the show takes no pledges, or on an unknown host", () => {
    expect(isPledgeReady({ ...READY, pledgeEnabled: false })).toBe(false);
    expect(isPledgeReady({ ...READY, hostname: "staging.example.com" })).toBe(false);
  });

  it("is not ready without both ids", () => {
    expect(isPledgeReady({ ...READY, podcastId: null })).toBe(false);
    expect(isPledgeReady({ ...READY, nomineeProfileId: null })).toBe(false);
  });
});
