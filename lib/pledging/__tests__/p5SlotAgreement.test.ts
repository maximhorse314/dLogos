import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { getAllowedActions } from "@/lib/pledging/server";
import type { ConditionalPledgeStatus, PledgeStatus } from "@/interfaces/pledge";
import { ADMITTED_PLEDGE_STATE_PAIRS } from "@/interfaces/pledge";

/**
 * P5-R3: `can_pledge_more` AGAINST THE SLOT THE DATABASE ACTUALLY ENFORCES.
 *
 * `getAllowedActions` is a pure mapper with no database, so its notion of "this pledge
 * occupies the nomination slot" is a TypeScript copy of `pledge_counts_publicly`'s
 * membership -- a second copy of a definition whose entire purpose is being single. This is
 * the same problem `p4UnionAgreement` solves for the state-pair CHECK, and it is solved the
 * same way: read the SQL and compare.
 *
 * A DIVERGENCE IS SILENT IN BOTH DIRECTIONS:
 *  - too NARROW and a fan is offered "pledge more" on a nomination whose slot is taken, then
 *    meets a 23505 from the unique index with nothing useful to tell them;
 *  - too WIDE and the affordance vanishes from a pledge that could legitimately be replaced,
 *    which is the state the flag was hardcoded `true` to avoid in the first place.
 */

const REPO = process.cwd();
const MIGRATIONS_DIR = join(REPO, "supabase/migrations");

/**
 * The conditional statuses `pledge_counts_publicly` admits, read from the LAST migration
 * that defines the function so a later CREATE OR REPLACE wins.
 *
 * Anchored on the function's body rather than on a file-wide scan, because these migrations
 * discuss their own status lists in prose above the DDL and a whole-file regex would collect
 * the commentary as data.
 *
 * A FILE THAT NAMES THE FUNCTION IS NOT A FILE THAT DEFINES IT, and the first version of
 * this parser got that wrong: 20260812100501 cites
 * `CREATE OR REPLACE FUNCTION public.pledge_counts_publicly(...)` in the comment recording
 * the REINDEX coupling, so "the last file mentioning the function" selected a migration with
 * no body in it. Requiring the parameter list too is what distinguishes a definition from a
 * reference.
 */
function slotMembershipFromSql(): string[] {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .filter((name) => {
      const source = readFileSync(join(MIGRATIONS_DIR, name), "utf8");
      return (
        source.includes("FUNCTION public.pledge_counts_publicly") &&
        source.includes("p_conditional_status IN (")
      );
    });
  expect(files.length).toBeGreaterThan(0);

  const source = readFileSync(join(MIGRATIONS_DIR, files[files.length - 1]!), "utf8");
  const bodyStart = source.indexOf("FUNCTION public.pledge_counts_publicly");
  const inStart = source.indexOf("p_conditional_status IN (", bodyStart);
  expect(inStart).toBeGreaterThan(bodyStart);
  const inEnd = source.indexOf(")", inStart);
  const list = source.slice(inStart + "p_conditional_status IN (".length, inEnd);

  return Array.from(list.matchAll(/'([a-z_]+)'/g)).map((m) => m[1]);
}

/** Every admitted pair, so the sweep below is exhaustive rather than sampled. */
function pairs(): ReadonlyArray<readonly [PledgeStatus, ConditionalPledgeStatus]> {
  return ADMITTED_PLEDGE_STATE_PAIRS;
}

describe("the slot membership behind can_pledge_more", () => {
  it("reads a non-empty membership out of the migration", () => {
    // Guards the parser itself: an anchor that stopped matching would otherwise make every
    // assertion below vacuously true.
    const sql = slotMembershipFromSql();
    expect(sql.length).toBeGreaterThan(0);
    expect(sql).toContain("active");
  });

  it("agrees with the SQL predicate exactly", () => {
    const sql = slotMembershipFromSql().sort();

    // Derived from the flag rather than from a duplicated list here: a third copy would
    // drift from both of the other two. A confirmed pledge occupies the slot exactly when
    // `can_pledge_more` is false.
    const derived = pairs()
      .filter(([status, conditional]) => {
        if (status !== "confirmed") return false;
        return !getAllowedActions({ status, conditional_status: conditional }).can_pledge_more;
      })
      .map(([, conditional]) => conditional)
      .sort();

    expect(derived).toEqual(sql);
  });
});

describe("can_pledge_more (P5-R3)", () => {
  it("is true for a pending draft, because pledge-more IS the redraft", () => {
    expect(
      getAllowedActions({ status: "pending", conditional_status: "none" }).can_pledge_more
    ).toBe(true);
  });

  it("is false for every pledge holding the slot", () => {
    for (const conditional of slotMembershipFromSql() as ConditionalPledgeStatus[]) {
      expect(
        getAllowedActions({ status: "confirmed", conditional_status: conditional }).can_pledge_more
      ).toBe(false);
    }
  });

  /**
   * The boundary the slot index and this flag have to agree on, spelled out: a CURABLE
   * DECLINE still holds the slot (P4-R2 keeps that pledge counting publicly, and the backer
   * has not withdrawn), while a REVOKED one has released it and "pledge more" is precisely
   * the way back in.
   */
  it("holds the slot through a curable decline and releases it on revocation", () => {
    expect(
      getAllowedActions({ status: "confirmed", conditional_status: "failed" }).can_pledge_more
    ).toBe(false);
    expect(
      getAllowedActions({ status: "confirmed", conditional_status: "canceled" }).can_pledge_more
    ).toBe(true);
  });

  it("is true from every terminal state, which is where a new pledge is the only action", () => {
    const terminal: ReadonlyArray<readonly [PledgeStatus, ConditionalPledgeStatus]> = [
      ["expired", "expired"],
      ["canceled", "canceled"],
      ["refunded", "charged"],
      ["refunded", "refunded"],
    ];
    for (const [status, conditional] of terminal) {
      expect(getAllowedActions({ status, conditional_status: conditional }).can_pledge_more).toBe(
        true
      );
    }
  });

  it("answers for every pair the database admits, so no state is left undecided", () => {
    for (const [status, conditional] of pairs()) {
      const flags = getAllowedActions({ status, conditional_status: conditional });
      expect(typeof flags.can_pledge_more).toBe("boolean");
    }
  });
});
