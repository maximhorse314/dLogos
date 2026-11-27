import {
  effectivePledgeEnabled,
  parsePledgeOverride,
  showPledgeEnabled,
  showPledgeSetting,
} from "@/lib/pledging/pledgeSwitch";

/**
 * THE rule both the SQL (`public.nomination_pledge_enabled`) and every TypeScript
 * reader follow: a nomination's own override when it has one, else the show's switch.
 * The reads (services/pledges/switchReads.ts) are tested on real rows in
 * services/__tests__/pglite/pledgeConfig.pglite.ts.
 */
describe("effectivePledgeEnabled", () => {
  it("uses the show's switch when the nomination has no override", () => {
    expect(effectivePledgeEnabled(true, null)).toBe(true);
    expect(effectivePledgeEnabled(false, null)).toBe(false);
    expect(effectivePledgeEnabled(true, undefined)).toBe(true);
  });

  it("lets a nomination override the show either way", () => {
    expect(effectivePledgeEnabled(false, true)).toBe(true);
    expect(effectivePledgeEnabled(true, false)).toBe(false);
  });
});

describe("showPledgeEnabled", () => {
  it("is on only for a stored boolean true while pledging is off by default", () => {
    expect(showPledgeEnabled({ pledge_enabled: true })).toBe(true);
    expect(showPledgeEnabled({ pledge_enabled: "true" })).toBe(false);
    expect(showPledgeEnabled({ pledge_enabled: false })).toBe(false);
    expect(showPledgeEnabled({})).toBe(false);
    expect(showPledgeEnabled(null)).toBe(false);
  });

  it("gives a show with no switch of its own the global default, and keeps a stored boolean either way", () => {
    expect(showPledgeEnabled({}, true)).toBe(true);
    expect(showPledgeEnabled(null, true)).toBe(true);
    // Not a stored boolean, so not the show's own choice: it follows the default.
    expect(showPledgeEnabled({ pledge_enabled: "false" }, true)).toBe(true);
    // A show switched OFF stays off when everything else defaults on.
    expect(showPledgeEnabled({ pledge_enabled: false }, true)).toBe(false);
    expect(showPledgeEnabled({ pledge_enabled: true }, false)).toBe(true);
  });
});

describe("showPledgeSetting", () => {
  it("says whether the show set its own switch or follows the default", () => {
    expect(showPledgeSetting({ pledge_enabled: false }, true)).toEqual({ enabled: false, isDefault: false });
    expect(showPledgeSetting({ pledge_enabled: true }, false)).toEqual({ enabled: true, isDefault: false });
    expect(showPledgeSetting({}, true)).toEqual({ enabled: true, isDefault: true });
    expect(showPledgeSetting(null, false)).toEqual({ enabled: false, isDefault: true });
  });
});

describe("parsePledgeOverride", () => {
  it("keeps true and false and reads anything else as no override", () => {
    expect(parsePledgeOverride(true)).toBe(true);
    expect(parsePledgeOverride(false)).toBe(false);
    expect(parsePledgeOverride(null)).toBeNull();
    expect(parsePledgeOverride(undefined)).toBeNull();
    expect(parsePledgeOverride("false")).toBeNull();
  });
});
