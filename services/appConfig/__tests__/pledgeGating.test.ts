import { PLEDGE_GATING_KEYS, resolvePledgeGating } from "@/services/appConfig/pledgeGating";

// The pure resolver: app_configs is a key/value table of TEXT values, and every anomaly resolves
// to false (see the file header for why this inverts getSeedingGuardrails). The read itself
// (getPledgeGating / readPledgeGating, incl. fail-closed on a throwing database) is tested on real
// rows in services/__tests__/pglite/pledgeConfig.pglite.ts.

/**
 * Every switch closed. P3 added a THIRD (`pledge_communications_enabled`), so these
 * assertions are restated rather than relaxed: the resolver's contract genuinely changed
 * shape, and a test still comparing two fields would stop noticing whether the new one
 * fails closed, which is the only property that matters here.
 */
const ALL_OFF = {
  savingEnabled: false,
  chargingEnabled: false,
  communicationsEnabled: false,
  enabledByDefault: false,
};

describe("resolvePledgeGating (pure)", () => {
  it("reads \"true\" as enabled for each switch independently", () => {
    expect(
      resolvePledgeGating([
        { key: "pledge_saving_enabled", value: "true" },
        { key: "pledge_charging_enabled", value: "false" },
      ])
    ).toEqual({ ...ALL_OFF, savingEnabled: true });

    expect(
      resolvePledgeGating([
        { key: "pledge_saving_enabled", value: "false" },
        { key: "pledge_charging_enabled", value: "true" },
      ])
    ).toEqual({ ...ALL_OFF, chargingEnabled: true });
  });

  it("treats a MISSING row as off (a switch nobody set is not a switch somebody turned on)", () => {
    expect(resolvePledgeGating([{ key: "pledge_saving_enabled", value: "true" }])).toEqual({
      ...ALL_OFF,
      savingEnabled: true,
    });
    expect(resolvePledgeGating([])).toEqual(ALL_OFF);
    expect(resolvePledgeGating(null)).toEqual(ALL_OFF);
  });

  it("treats garbage values as off rather than guessing at intent", () => {
    for (const value of ["TRUE", "True", "1", "yes", "on", "enabled", " true", "", "  ", "tru"]) {
      expect(
        resolvePledgeGating([
          { key: "pledge_saving_enabled", value },
          { key: "pledge_charging_enabled", value },
        ])
      ).toEqual(ALL_OFF);
    }
  });

  it("treats a non-string value as off (the column is TEXT; anything else is an anomaly)", () => {
    expect(
      resolvePledgeGating([
        { key: "pledge_saving_enabled", value: true },
        { key: "pledge_charging_enabled", value: 1 },
      ])
    ).toEqual(ALL_OFF);
    expect(
      resolvePledgeGating([
        { key: "pledge_saving_enabled", value: null },
        { key: "pledge_charging_enabled", value: undefined },
      ])
    ).toEqual(ALL_OFF);
  });

  it("ignores unrelated keys", () => {
    expect(
      resolvePledgeGating([
        { key: "environment", value: "production" },
        { key: "password_protection_enabled", value: "true" },
      ])
    ).toEqual(ALL_OFF);
  });

  it("takes the LAST row when a key is duplicated (deterministic, not a throw)", () => {
    expect(
      resolvePledgeGating([
        { key: "pledge_saving_enabled", value: "true" },
        { key: "pledge_saving_enabled", value: "false" },
      ])
    ).toEqual(ALL_OFF);
  });
});

/**
 * P3's third switch, gating the communications outbox's ENQUEUE side.
 *
 * Its own block because the property worth pinning is INDEPENDENCE: receipts are armed by a
 * copy-review decision (the affirmation receipt names a dollar figure and a charity in one
 * sentence, and that clause set is with counsel), not by the money decisions the other two
 * gate. Turning saving on must not thereby turn receipts on, or the other way round.
 */
describe("pledge_communications_enabled (P3)", () => {
  it("is read in the same query as the other two", () => {
    expect([...PLEDGE_GATING_KEYS]).toContain("pledge_communications_enabled");
  });

  it("turns on independently of saving and charging", () => {
    expect(resolvePledgeGating([{ key: "pledge_communications_enabled", value: "true" }])).toEqual({
      ...ALL_OFF,
      communicationsEnabled: true,
    });
  });

  it("stays off when the other two are on", () => {
    expect(
      resolvePledgeGating([
        { key: "pledge_saving_enabled", value: "true" },
        { key: "pledge_charging_enabled", value: "true" },
      ])
    ).toEqual({ ...ALL_OFF, savingEnabled: true, chargingEnabled: true });
  });

  it("fails CLOSED on every anomaly, like its siblings", () => {
    expect(resolvePledgeGating([{ key: "pledge_communications_enabled", value: "TRUE" }])).toEqual(
      ALL_OFF
    );
    expect(resolvePledgeGating([{ key: "pledge_communications_enabled", value: true }])).toEqual(
      ALL_OFF
    );
  });
});

/**
 * `pledge_enabled_by_default` (2026-10-12): what a show with NO pledging switch of its
 * own gets. Off by default and fail-closed like its siblings, so shipping the code
 * changes nothing until an admin turns it on.
 */
describe("pledge_enabled_by_default", () => {
  it("is read in the same query as the other switches", () => {
    expect(PLEDGE_GATING_KEYS).toContain("pledge_enabled_by_default");
  });

  it("turns on independently of the other three", () => {
    expect(resolvePledgeGating([{ key: "pledge_enabled_by_default", value: "true" }])).toEqual({
      ...ALL_OFF,
      enabledByDefault: true,
    });
  });

  it("fails CLOSED on every anomaly", () => {
    expect(resolvePledgeGating([{ key: "pledge_enabled_by_default", value: "TRUE" }])).toEqual(ALL_OFF);
    expect(resolvePledgeGating([{ key: "pledge_enabled_by_default", value: true }])).toEqual(ALL_OFF);
    expect(resolvePledgeGating([])).toEqual(ALL_OFF);
  });
});
