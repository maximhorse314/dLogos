import {
  buildSupporterRows,
  type SupporterMoney,
  type SupporterSignature,
} from "@/lib/nomination/supporterRows";

/**
 * The rail's whole claim is "these people support this nomination", so the tests are about
 * WHO APPEARS and WHOSE MONEY IS ON WHICH ROW. A merge that folds two strangers together
 * puts one person's pledge under another person's name, which is the failure this module
 * exists to make impossible.
 */

const sig = (over: Partial<SupporterSignature> = {}): SupporterSignature => ({
  id: "sig-1",
  profileId: null,
  displayName: "Voter",
  avatarUrl: null,
  createdAt: "2026-08-01T00:00:00.000Z",
  comment: null,
  ...over,
});

const money = (over: Partial<SupporterMoney> = {}): SupporterMoney => ({
  id: "m-1",
  profileId: null,
  displayName: "Backer",
  avatarUrl: null,
  amountCents: 1_000,
  at: "2026-08-01T00:00:00.000Z",
  ...over,
});

describe("who reaches the supporters rail", () => {
  /* The defect: the rail read signatures alone and called the result supporters. */
  it("includes a booster who never voted", () => {
    const rows = buildSupporterRows({ boosts: [money({ displayName: "Boosty" })] }, "recent");
    expect(rows.map((r) => r.displayName)).toEqual(["Boosty"]);
    expect(rows[0].kind).toBe("booster");
    expect(rows[0].boostCents).toBe(1_000);
  });

  it("includes a pledger who never voted", () => {
    const rows = buildSupporterRows({ pledges: [money({ displayName: "Pledgy" })] }, "recent");
    expect(rows.map((r) => r.displayName)).toEqual(["Pledgy"]);
    expect(rows[0].kind).toBe("pledger");
  });

  it("keeps a plain voter a voter", () => {
    const rows = buildSupporterRows({ signatures: [sig()] }, "recent");
    expect(rows[0].kind).toBe("voter");
    expect(rows[0].pledgeCents).toBe(0);
    expect(rows[0].boostCents).toBe(0);
  });
});

describe("merging is by profile id and nothing else", () => {
  it("folds one person's vote, boost and pledge into a single row", () => {
    const rows = buildSupporterRows(
      {
        signatures: [sig({ profileId: "p1", displayName: "Ada", comment: "Please make this." })],
        boosts: [money({ profileId: "p1", amountCents: 500 })],
        pledges: [money({ profileId: "p1", amountCents: 2_500 })],
      },
      "recent"
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].boostCents).toBe(500);
    expect(rows[0].pledgeCents).toBe(2_500);
    expect(rows[0].comment).toBe("Please make this.");
    /* Pledger beats booster beats voter — one ring, the largest commitment. */
    expect(rows[0].kind).toBe("pledger");
  });

  /*
   * THE ERROR WORTH BEING LOUD ABOUT. Two different people both showing as "Anonymous" must
   * never share a row: the merged row would put one of them's money under the other's name.
   * Showing one person twice is the lesser wrong, so identity-less rows stay separate.
   */
  it("never merges two identity-less rows that share a display name", () => {
    const rows = buildSupporterRows(
      {
        boosts: [
          money({ id: "b1", profileId: null, displayName: "Anonymous", amountCents: 100 }),
          money({ id: "b2", profileId: null, displayName: "Anonymous", amountCents: 9_900 }),
        ],
      },
      "recent"
    );

    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.boostCents).sort((a, b) => a - b)).toEqual([100, 9_900]);
  });

  /* Two boosts from one person are one supporter who gave the sum, not the last amount. */
  it("sums repeat contributions from the same profile", () => {
    const rows = buildSupporterRows(
      {
        boosts: [
          money({ id: "b1", profileId: "p1", amountCents: 300 }),
          money({ id: "b2", profileId: "p1", amountCents: 700 }),
        ],
      },
      "recent"
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].boostCents).toBe(1_000);
  });

  it("takes the most recent contribution as the row's time", () => {
    const rows = buildSupporterRows(
      {
        signatures: [sig({ profileId: "p1", createdAt: "2026-08-01T00:00:00.000Z" })],
        boosts: [money({ profileId: "p1", at: "2026-08-09T00:00:00.000Z" })],
      },
      "recent"
    );
    expect(rows[0].time).toBe("2026-08-09T00:00:00.000Z");
  });

  /* A source with no image must not blank an avatar another source supplied. */
  it("keeps an avatar supplied by any one source", () => {
    const rows = buildSupporterRows(
      {
        signatures: [sig({ profileId: "p1", avatarUrl: null })],
        boosts: [money({ profileId: "p1", avatarUrl: "https://example.com/a.png" })],
      },
      "recent"
    );
    expect(rows[0].avatarUrl).toBe("https://example.com/a.png");
  });

  /* The vote card's recent list reads "Voter #42" off this; only a real ordinal counts. */
  it("carries the vote's ordinal onto the merged row, and nothing else invents one", () => {
    const rows = buildSupporterRows(
      {
        signatures: [
          sig({ id: "s1", profileId: "p1", signatureNumber: 42 }),
          sig({ id: "s2", profileId: "p2", signatureNumber: 0 }),
        ],
        boosts: [money({ profileId: "p1" }), money({ id: "b3", profileId: "p3" })],
      },
      "recent"
    );
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r.signatureNumber]));
    expect(byKey).toEqual({ "profile:p1": 42, "profile:p2": null, "profile:p3": null });
  });
});

describe("the three orders", () => {
  const sources = {
    signatures: [sig({ id: "s1", profileId: "voter", createdAt: "2026-08-10T00:00:00.000Z" })],
    boosts: [
      money({ id: "b1", profileId: "small", amountCents: 100, at: "2026-08-02T00:00:00.000Z" }),
      money({ id: "b2", profileId: "big", amountCents: 9_000, at: "2026-08-01T00:00:00.000Z" }),
    ],
    pledges: [
      money({ id: "p1", profileId: "pledger", amountCents: 5_000, at: "2026-08-03T00:00:00.000Z" }),
    ],
  };

  it("puts the newest first on Recent, whatever they gave", () => {
    const rows = buildSupporterRows(sources, "recent");
    expect(rows[0].key).toBe("profile:voter");
  });

  /* The money orders are leaderboards, so they carry only people with that kind of money. */
  it("ranks Top Boosters by boost total and excludes everyone else", () => {
    const rows = buildSupporterRows(sources, "boosters");
    expect(rows.map((r) => r.key)).toEqual(["profile:big", "profile:small"]);
  });

  it("ranks Top Pledgers by pledge total and excludes everyone else", () => {
    const rows = buildSupporterRows(sources, "pledgers");
    expect(rows.map((r) => r.key)).toEqual(["profile:pledger"]);
  });

  it("honours the limit", () => {
    const boosts = Array.from({ length: 30 }, (_, i) =>
      money({ id: `b${i}`, profileId: `p${i}`, amountCents: i + 1 })
    );
    expect(buildSupporterRows({ boosts }, "boosters", 5)).toHaveLength(5);
  });
});
