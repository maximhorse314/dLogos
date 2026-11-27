import { derivePrivacyFigures } from "../useNominationPledgeData";

/**
 * C1's residual, pinned where it can actually fail.
 *
 * The surface tests mock the whole data hook, so the arithmetic behind "N more backers are not
 * shown by choice" had no test that could catch a wrong formula -- a mutation restoring the old
 * `unique_backers - named_backer_count` subtraction survived all 31 of them. These exercise the
 * derivation directly.
 *
 * The bug being guarded: `unique_backers` counts over `pledge_counts_publicly`, which admits
 * `(confirmed, failed)`; the board counts over `pledge_on_leaderboard`, which does not, and it
 * lists each null-backer pledge separately. Their difference therefore contains named backers
 * whose charge declined and deleted accounts -- neither of whom chose anything.
 */
describe("derivePrivacyFigures", () => {
  /** The reviewer's fixture: 8 live named + 2 private + 1 named-whose-charge-declined. */
  const REVIEWER_CASE = { unique_backers: 11, private_backer_count: 2 };

  it("reports only the backers who chose privacy", () => {
    expect(derivePrivacyFigures(REVIEWER_CASE).privateBackerCount).toBe(2);
  });

  it("does not report the declined backer as having chosen privacy", () => {
    // 11 - 8 = 3 was the old answer, and the sentence said "3 more backers are not shown by
    // choice" over two who chose it.
    const boardSize = 8;
    expect(derivePrivacyFigures(REVIEWER_CASE).privateBackerCount).not.toBe(
      REVIEWER_CASE.unique_backers - boardSize
    );
  });

  it("is unaffected by how many rows the board happens to return", () => {
    // The figure cannot depend on the board at all -- truncation, deleted accounts and declined
    // charges all change the board's size without changing who chose privacy.
    for (const boardSize of [0, 1, 5, 8, 20]) {
      void boardSize;
      expect(derivePrivacyFigures(REVIEWER_CASE).privateBackerCount).toBe(2);
    }
  });

  it("clamps a nonsensical negative to zero rather than rendering it", () => {
    expect(derivePrivacyFigures({ unique_backers: 3, private_backer_count: -1 }).privateBackerCount).toBe(0);
  });

  describe("allBackersPrivate", () => {
    it("is true only when every countable backer chose privacy", () => {
      expect(derivePrivacyFigures({ unique_backers: 2, private_backer_count: 2 }).allBackersPrivate).toBe(true);
    });

    it("is false when some backers are named", () => {
      expect(derivePrivacyFigures({ unique_backers: 3, private_backer_count: 2 }).allBackersPrivate).toBe(false);
    });

    /**
     * The case an empty board would have got wrong. One countable pledge, a declined charge, so
     * the board is empty and NOBODY chose privacy: "every backer chose not to be named" would be
     * false about the only backer there is.
     */
    it("is false when the board is empty because the only pledge is a declined charge", () => {
      expect(derivePrivacyFigures({ unique_backers: 1, private_backer_count: 0 }).allBackersPrivate).toBe(false);
    });

    it("is false with no backers at all, so an empty nomination says nothing", () => {
      expect(derivePrivacyFigures({ unique_backers: 0, private_backer_count: 0 }).allBackersPrivate).toBe(false);
    });
  });
});
