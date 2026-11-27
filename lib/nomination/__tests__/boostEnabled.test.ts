import { boostEnabledFor } from "@/lib/nomination/boostEnabled";

/**
 * THE DEFAULT IS THE WHOLE POINT of this helper, so it is what gets pinned hardest.
 *
 * `boost_enabled` shipped opt-in, which left every page config written before the flag
 * reading as a deliberate "no boosts" that nobody had chosen. Flipping the absent case is
 * the change; keeping an explicit `false` honoured is what stops it becoming an override.
 */
describe("boostEnabledFor", () => {
  it("takes boosts when no config expressed a preference", () => {
    expect(boostEnabledFor()).toBe(true);
    expect(boostEnabledFor(null, undefined)).toBe(true);
    expect(boostEnabledFor({})).toBe(true);
  });

  /* An admin who turned boosts off turned them off. The default never overrules a choice. */
  it("honours an explicit false", () => {
    expect(boostEnabledFor({ boost_enabled: false })).toBe(false);
  });

  it("honours an explicit true", () => {
    expect(boostEnabledFor({ boost_enabled: true })).toBe(true);
  });

  /*
   * ARGUMENT ORDER IS PRECEDENCE. The guest page passes its unsaved local edit first, so an
   * admin who just flipped the switch sees the page follow before the write lands.
   */
  it("lets the first config that has an answer give it", () => {
    expect(boostEnabledFor({ boost_enabled: false }, { boost_enabled: true })).toBe(false);
    expect(boostEnabledFor({ boost_enabled: true }, { boost_enabled: false })).toBe(true);
  });

  /* A local edit that says nothing about boosts must fall through, not answer "off". */
  it("falls through a config with no opinion to one that has one", () => {
    expect(boostEnabledFor({}, { boost_enabled: false })).toBe(false);
    expect(boostEnabledFor(null, { boost_enabled: false })).toBe(false);
  });
});
