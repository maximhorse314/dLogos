/**
 * WHEN THE JOURNEY OFFERS A PLEDGE (C1, 2026-10-07). The server decides, and all four must
 * hold: the podcast takes pledges, the pair resolves a beneficiary, saving is switched on,
 * and the host shows the pledging UI (production included since 2026-10-08).
 */
import { journeyOffersPledge, withPledgeOffer } from "../journeyPledge";

const ALL = { hostname: "testnet.dlogos.xyz", pledgeEnabled: true, hasBeneficiary: true, savingEnabled: true };

it("offers a pledge only when all four hold", () => {
  expect(journeyOffersPledge(ALL)).toBe(true);
  expect(journeyOffersPledge({ ...ALL, pledgeEnabled: false })).toBe(false);
  expect(journeyOffersPledge({ ...ALL, hasBeneficiary: false })).toBe(false);
  expect(journeyOffersPledge({ ...ALL, savingEnabled: false })).toBe(false);
  expect(journeyOffersPledge({ ...ALL, hostname: "localhost" })).toBe(true);
});

it("offers one on dlogos.xyz, and never on an unknown or missing host", () => {
  expect(journeyOffersPledge({ ...ALL, hostname: "dlogos.xyz" })).toBe(true);
  expect(journeyOffersPledge({ ...ALL, hostname: "dlogos.xyz", savingEnabled: false })).toBe(false);
  expect(journeyOffersPledge({ ...ALL, hostname: "staging.example.com" })).toBe(false);
  expect(journeyOffersPledge({ ...ALL, hostname: null })).toBe(false);
});

it("sets the flag on the three journey entries and leaves the rest alone", () => {
  expect(withPledgeOffer({ kind: "nominate" }, true)).toEqual({ kind: "nominate", pledge: true });
  expect(withPledgeOffer({ kind: "quick" }, true)).toEqual({ kind: "quick", pledge: true });
  expect(withPledgeOffer({ kind: "voted", pledge: false }, true)).toEqual({ kind: "voted", pledge: true });
  expect(withPledgeOffer({ kind: "voted", pledge: true }, false)).toEqual({ kind: "voted", pledge: false });
  expect(withPledgeOffer({ kind: "pledge" }, true)).toEqual({ kind: "pledge" });
  expect(withPledgeOffer({ kind: "rally" }, true)).toEqual({ kind: "rally" });
});
