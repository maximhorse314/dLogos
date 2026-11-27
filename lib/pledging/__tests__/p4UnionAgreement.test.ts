import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import type { ConditionalPledgeStatus, PledgeEvent } from "@/interfaces/pledge";
import { ADMITTED_PLEDGE_STATE_PAIRS, pledgeStatePairKey } from "@/interfaces/pledge";
// The refund writer guards with this predicate (services/pledges/webhook/refund.ts).
import { isAdmittedPledgeStatePair as isRefundPledgeStateWritable } from "@/interfaces/pledge";

/**
 * I5: THE P4 UNIONS AGAINST THE CHECKS TRACK A RECREATED.
 *
 * S13 is this exact lesson, and it is the most expensive one in this feature's history:
 * `event_type` was bare TEXT with its union living only in TypeScript, and it went unconstrained
 * in the database for months because nothing compared the two. P4 adds four event types and one
 * conditional status, and the CHECKs that admit them were drop-and-recreated in Track A's
 * migrations. Nothing structural connected the two sides.
 *
 * A DIVERGENCE HERE IS SILENT IN BOTH DIRECTIONS, which is why it needs a test rather than care:
 *  - A value in TypeScript and not in the CHECK writes fine in every unit test (they mock the
 *    client) and raises 23514 on the first real insert. `insertPledgeEvent` is called after the
 *    operative write on money paths, so the throw lands where it can least afford to.
 *  - A value in the CHECK and not in TypeScript compiles, and then a `switch` over the union has no
 *    branch for a row the database can legally hold, so a real event renders as nothing.
 *
 * The unions are read STRUCTURALLY from the interface file rather than from a hand-kept list here,
 * because a hand-kept list is a third copy and would drift from both.
 */

const REPO = process.cwd();
const MIGRATIONS_DIR = join(REPO, "supabase/migrations");

/** The migration files that recreate a CHECK, newest last, so the live definition wins. */
function migrationsMentioning(needle: string): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .filter((name) => readFileSync(join(MIGRATIONS_DIR, name), "utf8").includes(needle));
}

/**
 * The values a named CHECK admits, from the LAST migration that defines it.
 *
 * Anchored on the constraint name and then on the first `IN (...)` after it, because these
 * migrations discuss their own values in prose above the DDL and a file-wide scan would collect the
 * commentary as well as the constraint.
 *
 * The character class ADMITS DIGITS. `reminder_day_60_sent` and `reminder_day_170_sent` are real
 * members of this union, and a `[a-z_]` class dropped them from both sides at once — which two
 * equal-but-wrong lists would have hidden completely. The minimum-length assertions are what
 * caught it, and they are why they exist.
 */
function checkValues(constraintName: string): string[] {
  const files = migrationsMentioning(constraintName);
  expect(files.length).toBeGreaterThan(0);

  const source = readFileSync(join(MIGRATIONS_DIR, files[files.length - 1]!), "utf8");
  const at = source.lastIndexOf(constraintName);
  const after = source.slice(at);
  const list = /IN\s*\(([^)]*)\)/.exec(after);
  expect(list).not.toBeNull();

  return Array.from(list![1].matchAll(/'([a-z0-9_]+)'/g)).map((match) => match[1]).sort();
}

/**
 * The union members declared in `interfaces/pledge.ts`, read from the source.
 *
 * `anchor` is the declaration for a top-level type alias and the FIELD for an inline union:
 * `PledgeEvent.event_type` is a union inside an interface, so anchoring on the interface would
 * stop at the first field's semicolon and read zero members — a shape that fails LOUDLY here
 * because every caller asserts a minimum length, rather than passing vacuously.
 */
function unionMembers(anchor: string): string[] {
  const source = readFileSync(join(REPO, "interfaces/pledge.ts"), "utf8");

  /**
   * COMMENTS ARE STRIPPED BEFORE THE SLICE, not after, and the order is the whole trick. These
   * unions carry a docblock between members explaining why each value exists, and slicing to the
   * first `;` on the raw source ends at whatever semicolon a sentence happens to contain — which
   * silently truncated this union to 14 of its 20 members. Stripping first means only code
   * punctuation can end the slice.
   */
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  const at = code.indexOf(anchor);
  expect(at).toBeGreaterThan(-1);

  const body = code.slice(at, code.indexOf(";", at));

  return Array.from(body.matchAll(/"([a-z0-9_]+)"/g)).map((match) => match[1]).sort();
}

describe("the P4 unions and Track A's CHECKs", () => {
  it("agrees on every pledge event type", () => {
    const declared = unionMembers("  event_type:");
    const admitted = checkValues("podcast_pledge_events_event_type_check");

    expect(declared.length).toBeGreaterThanOrEqual(20);
    expect(declared).toEqual(admitted);
  });

  /** The four P4 additions specifically, so a partial recreate is named rather than diffed. */
  it("admits the four event types P4 added", () => {
    const admitted = checkValues("podcast_pledge_events_event_type_check");
    const p4: PledgeEvent["event_type"][] = [
      "pledge_renewed",
      "pledge_reactivated",
      "pledge_closed_by_admin",
      "reaffirmation_required",
    ];

    for (const value of p4) {
      expect(admitted).toContain(value);
    }
  });

  it("agrees on every conditional pledge status", () => {
    const declared = unionMembers("export type ConditionalPledgeStatus");
    const admitted = checkValues("podcast_pledges_conditional_status_check");

    expect(declared.length).toBeGreaterThanOrEqual(9);
    expect(declared).toEqual(admitted);
  });

  /**
   * `charging` is the mutex, and TypeScript was ONE VALUE BEHIND the database for three phases: it
   * compiled only because the two places that mentioned the string treated it as a bare `string`
   * inside an array. This is the assertion that would have caught that.
   */
  it("admits `charging`, the mutex the claim transitions into", () => {
    const charging: ConditionalPledgeStatus = "charging";
    expect(checkValues("podcast_pledges_conditional_status_check")).toContain(charging);
    expect(unionMembers("export type ConditionalPledgeStatus")).toContain(charging);
  });

  it("agrees on every communication kind", () => {
    const declared = unionMembers("export type PledgeCommunicationKind");
    const admitted = checkValues("podcast_pledge_communications_kind_check");

    expect(declared.length).toBeGreaterThanOrEqual(8);
    expect(declared).toEqual(admitted);
  });
});

/**
 * C2: THE ADMITTED PAIR SET, and why a mirror of it is worth the risk of a second copy.
 *
 * The refund writers are the only writers that COMPUTE a pair rather than choosing one, so they are
 * the only ones that can compute an illegal pair from legal inputs. They therefore consult the set
 * before writing and record a refusal instead of raising 23514 in a webhook (redelivered forever) or
 * in an admin route AFTER the money has left.
 *
 * The guard used to hardcode ONE pair, `(refunded, none)`, because that was the pair the migration
 * named when it dropped it. Everything else the writers can compute was unguarded, so a pledge
 * carrying a succeeded send-later charge while its own status was `failed`, `expired`, `canceled` or
 * `pending` would still have produced the 23514 the guard exists to prevent.
 *
 * These tests are the structural half: the mirror is compared to the migration's own DDL, so adding
 * a pair on one side without the other fails here rather than in production.
 */
function admittedPairsFromMigration(): string[] {
  const files = migrationsMentioning("podcast_pledges_status_pair_check");
  expect(files.length).toBeGreaterThan(0);

  /**
   * SQL COMMENTS ARE STRIPPED BEFORE THE SLICE, and the order is the whole trick — the same lesson
   * `unionMembers` above carries, hit again in a different language. Every admitted pair in this DDL
   * is annotated with the writer that produces it, and one of those sentences contains a semicolon,
   * so slicing the raw source to the first `;` ended three pairs in and reported 3 of 16.
   */
  const source = readFileSync(join(MIGRATIONS_DIR, files[files.length - 1]!), "utf8").replace(
    /--.*$/gm,
    ""
  );

  /**
   * Anchored on `ADD CONSTRAINT <name>` and sliced to the statement's own semicolon, which matters
   * twice. This migration discusses every pair in prose above the DDL in the same
   * `(status = '...' AND ...)` shape — including the DROPPED `(refunded, none)`, so a file-wide scan
   * would assert the mirror contains the one pair the migration exists to remove (that risk is now
   * doubly closed, since the prose is stripped above). And it recreates a
   * SECOND constraint further down (`podcast_pledge_events_event_type_check`), so anchoring on the
   * bare phrase `ADD CONSTRAINT` lands on that one and parses zero pairs. Both mistakes were made
   * here before the count assertion in the caller caught them.
   */
  const at = source.lastIndexOf("ADD CONSTRAINT podcast_pledges_status_pair_check");
  expect(at).toBeGreaterThan(-1);

  const end = source.indexOf(";", at);
  expect(end).toBeGreaterThan(at);

  const ddl = source.slice(at, end);
  const clauses = Array.from(
    ddl.matchAll(/status\s*=\s*'([a-z_]+)'\s*AND\s*conditional_status\s*=\s*'([a-z_]+)'/g)
  );

  return clauses.map(([, status, conditional]) => `${status}|${conditional}`).sort();
}

describe("the admitted (status, conditional_status) pairs", () => {
  it("mirrors the migration's CHECK exactly", () => {
    const declared = ADMITTED_PLEDGE_STATE_PAIRS.map(([status, conditional]) =>
      pledgeStatePairKey(status, conditional)
    ).sort();

    // A vacuous parse would make this pass with both sides empty, so the count is asserted first.
    // 16 is the fixpoint `20260812100406` computed over the writers.
    expect(declared).toHaveLength(16);
    expect(declared).toEqual(admittedPairsFromMigration());
  });

  it("does not admit `(refunded, none)`, the pair the migration dropped", () => {
    expect(admittedPairsFromMigration()).not.toContain("refunded|none");
    expect(isRefundPledgeStateWritable("refunded", "none")).toBe(false);
  });

  /**
   * `getRefundedPledgeState` returns the row's EXISTING conditional_status whenever it is not
   * `active | scheduled_for_charge | failed`, so a refund landing while a charge is in flight
   * computes `(refunded, charging)`. Nothing admits it, and the old single-pair guard let it through.
   */
  it("refuses `(refunded, charging)`, reachable when a refund lands mid-charge", () => {
    expect(isRefundPledgeStateWritable("refunded", "charging")).toBe(false);
  });

  /**
   * Refunding the send-later leg of a pledge that also has a send-now leg keeps the row's own
   * status and sets the conditional leg to `refunded`. Only `confirmed` and `refunded` are admitted
   * on the left, so the other four statuses are the `(X, refunded)` family the guard now covers.
   */
  it.each([
    ["pending" as const],
    ["failed" as const],
    ["expired" as const],
    ["canceled" as const],
  ])("refuses (%s, refunded)", (status) => {
    expect(isRefundPledgeStateWritable(status, "refunded")).toBe(false);
  });

  it("still writes every pair a refund legitimately reaches", () => {
    expect(isRefundPledgeStateWritable("confirmed", "refunded")).toBe(true);
    expect(isRefundPledgeStateWritable("refunded", "refunded")).toBe(true);
    expect(isRefundPledgeStateWritable("refunded", "charged")).toBe(true);
    expect(isRefundPledgeStateWritable("refunded", "canceled")).toBe(true);
    expect(isRefundPledgeStateWritable("refunded", "expired")).toBe(true);
  });
});
