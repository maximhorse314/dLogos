import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import {
  EVER_CHARGED_PLEDGE_CONDITIONAL_STATUSES,
  LIVE_PLEDGE_CONDITIONAL_STATUSES,
} from "@/lib/pledging/beneficiaryFreeze";
import { ADMITTED_PLEDGE_STATE_PAIRS } from "@/interfaces/pledge";

/**
 * THE BENEFICIARY FREEZE HAS ONE DEFINITION AND IT IS IN SQL.
 *
 * `public.pledge_freezes_beneficiary` decides whether a pledge pins the charity its
 * nomination names: the trigger calls it, and so does the RPC the admin beneficiaries route
 * reads, so nothing in the app re-derives the answer. What the app DOES still hold is the
 * list of LIVE conditional legs, because admin-close has to SELECT the pledges it will
 * revoke — and those two lists have to be the same list.
 *
 * A DIVERGENCE IS SILENT AND IT BREAKS THE RECOVERY PATH:
 *  - a leg that freezes but close does not revoke leaves a nomination closed, reported as
 *    successfully closed, and STILL frozen — the admin can never name the right charity,
 *    which is the exact dead end the freeze rewrite exists to remove;
 *  - a leg close revokes that does not freeze would have close cancelling consents for no
 *    reason the freeze rule recognises.
 *
 * Same technique as `p4UnionAgreement` and `p5SlotAgreement`: read the SQL, compare.
 */

const MIGRATIONS_DIR = join(process.cwd(), "supabase/migrations");
const FUNCTION_ANCHOR = "FUNCTION public.pledge_freezes_beneficiary";

/**
 * The LAST migration that DEFINES the function wins, so a later CREATE OR REPLACE is what
 * gets compared. A file that merely NAMES the function is not a file that defines it —
 * requiring the parameter list is what tells those apart, which is the trap the slot
 * agreement test documents having fallen into.
 */
// LF-normalized: a Windows checkout (core.autocrlf) has CRLF on disk, and the anchor spans a newline.
const readMigration = (name: string) =>
  readFileSync(join(MIGRATIONS_DIR, name), "utf8").replace(/\r\n/g, "\n");

function freezeFunctionBody(): string {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .filter((name) => {
      const source = readMigration(name);
      return source.includes(`${FUNCTION_ANCHOR}(\n  p_pledge_id UUID`);
    });
  expect(files.length).toBeGreaterThan(0);

  const source = readMigration(files[files.length - 1]!);
  const start = source.indexOf(`${FUNCTION_ANCHOR}(\n  p_pledge_id UUID`);
  const bodyStart = source.indexOf("AS $$", start);
  const bodyEnd = source.indexOf("$$;", bodyStart);
  expect(bodyStart).toBeGreaterThan(start);
  expect(bodyEnd).toBeGreaterThan(bodyStart);
  return source.slice(bodyStart, bodyEnd);
}

/** Every `p_conditional_status IN (...)` list in the body, in source order. */
function conditionalStatusLists(body: string): string[][] {
  return Array.from(body.matchAll(/p_conditional_status IN \(([^)]*)\)/g)).map((match) =>
    Array.from(match[1]!.matchAll(/'([a-z_]+)'/g)).map((literal) => literal[1]!)
  );
}

describe("the beneficiary freeze predicate", () => {
  it("parses two status lists out of the migration", () => {
    // Guards the parser itself: an anchor that stopped matching would make every assertion
    // below vacuously true, which is the failure mode a comparison test cannot afford.
    const lists = conditionalStatusLists(freezeFunctionBody());
    expect(lists).toHaveLength(2);
    expect(lists[0]).toContain("active");
    expect(lists[1]).toContain("charged");
  });

  it("agrees with the SQL on which conditional legs are LIVE", () => {
    const [live] = conditionalStatusLists(freezeFunctionBody());
    expect([...live!].sort()).toEqual([...LIVE_PLEDGE_CONDITIONAL_STATUSES].sort());
  });

  it("agrees with the SQL on which conditional legs prove a charge", () => {
    const [, everCharged] = conditionalStatusLists(freezeFunctionBody());
    expect([...everCharged!].sort()).toEqual([...EVER_CHARGED_PLEDGE_CONDITIONAL_STATUSES].sort());
  });

  /**
   * The live half is `confirmed` PAIRED with those legs, and every one of those pairs has to
   * be a pair the table actually admits. A member outside the CHECK would be a state the
   * freeze waits for and the database can never store.
   */
  it("names only conditional legs that `confirmed` is admitted to carry", () => {
    const confirmedLegs = ADMITTED_PLEDGE_STATE_PAIRS.filter(
      ([status]) => status === "confirmed"
    ).map(([, conditional]) => conditional);

    for (const leg of LIVE_PLEDGE_CONDITIONAL_STATUSES) {
      expect(confirmedLegs).toContain(leg);
    }
  });

  /**
   * The states admin-close revokes OUT of are the states that freeze. Read off close.ts's own
   * source rather than re-declared here, so the assertion is about the route rather than
   * about a copy of it.
   */
  it("is the same set admin-close revokes out of", () => {
    const source = readFileSync(
      join(process.cwd(), "legacy/to-port/api/v2/admin/pledges/nominations/[nominationKey]/close.ts"),
      "utf8"
    );
    expect(source).toContain("LIVE_PLEDGE_CONDITIONAL_STATUSES");
    expect(source).toContain("const OPEN_CONDITIONAL_STATUSES: string[] = [...LIVE_PLEDGE_CONDITIONAL_STATUSES];");
  });

  /**
   * The retired legs, pinned by exclusion. A canceled or expired consent names no charity and
   * nothing was taken under it, which is precisely what makes admin-close a recovery path:
   * revoke everything, and the assignment becomes writable again.
   */
  it("excludes the retired legs, which is what makes admin-close lead somewhere", () => {
    for (const retired of ["canceled", "expired", "none"]) {
      expect(LIVE_PLEDGE_CONDITIONAL_STATUSES).not.toContain(retired);
      expect(EVER_CHARGED_PLEDGE_CONDITIONAL_STATUSES).not.toContain(retired);
    }
  });
});
