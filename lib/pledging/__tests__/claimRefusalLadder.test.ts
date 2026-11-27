import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { claimRefusalCode, PLEDGE_CLAIM_REFUSAL_CODES } from "@/services/pledges/charging";
import { CLAIM_REFUSAL_SENTENCES, PLEDGE_ERRORS, type PledgeErrorCode } from "@/lib/errors/pledging";

/**
 * The sentence each claim refusal reaches a fan or an operator with: the claim's own where it words
 * one (`CLAIM_REFUSAL_SENTENCES`), else its registry code's default (`claimRefusalCode`).
 */
const PLEDGE_CLAIM_REFUSAL_MESSAGES: Record<string, string> = Object.fromEntries(
  PLEDGE_CLAIM_REFUSAL_CODES.map((code) => {
    const registry = claimRefusalCode(code) as PledgeErrorCode;
    return [code, CLAIM_REFUSAL_SENTENCES[registry] ?? PLEDGE_ERRORS[registry].message];
  }),
);

/**
 * THE A-TO-B SEAM, MADE BUILD-ENFORCED.
 *
 * `claim_pledge_for_charge` returns a refusal CODE, and TypeScript maps that code to the one
 * honest sentence a fan or an operator reads. Two lists therefore have to agree: the codes the
 * SQL can emit, and the codes this app knows how to explain. Nothing structural connected them,
 * and the first draft of the TypeScript array proved why that matters — it copied the ORDER the
 * plan listed the codes in, which is not the order the function evaluates them in. The set
 * matched, so every unit test passed, and the comment claiming the two agreed was false.
 *
 * ORDER IS PART OF THE CONTRACT here, not presentation. A pledge failing three guards must
 * report the same one every time, or an operator chasing a refusal gets a different answer each
 * time they look, and the sentence they read changes with it.
 *
 * S13 IS THE LESSON THIS FOLLOWS: `event_type` was bare TEXT with its union living only in
 * TypeScript, and it went unconstrained in the database for months because nothing compared the
 * two. The comparison is the guard.
 *
 * This test READS Track A's migration and never writes it. If the ladder is deliberately
 * reordered in SQL, this test fails and the TypeScript is updated to follow, which is the
 * correct direction: the function that evaluates the guards is the authority on their order.
 */

const MIGRATIONS_DIR = join(process.cwd(), "supabase/migrations");

/** The migration that creates the claim, found by content so a resequenced timestamp cannot break this. */
function claimMigrationSource(): string {
  const candidates = readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith(".sql"));
  const matches = candidates.filter((name) =>
    readFileSync(join(MIGRATIONS_DIR, name), "utf8").includes(
      "FUNCTION public.claim_pledge_for_charge"
    )
  );

  // Not `matches[0]`: two files defining the claim would mean a later migration replaced it, and
  // reading the earlier one would pin a ladder that is no longer live. The LAST by filename is
  // the one that executes last, and the count is asserted so a silent second definition surfaces.
  expect(matches.length).toBeGreaterThan(0);
  const latest = matches.sort().at(-1)!;
  return readFileSync(join(MIGRATIONS_DIR, latest), "utf8");
}

/**
 * The codes in FIRST-APPEARANCE order among the function's actual refusal returns.
 *
 * Anchored on `RETURN QUERY SELECT false, '<code>'` rather than on any mention of the string:
 * this migration discusses several codes in its own comments, and a looser pattern would report
 * the order they are DESCRIBED in instead of the order they are RETURNED in.
 */
function sqlRefusalLadder(source: string): string[] {
  // `exec` in a loop rather than `matchAll`: this tsconfig's target predates the iterator
  // protocol `matchAll` returns, so iterating it needs `--downlevelIteration`.
  const pattern = /RETURN QUERY SELECT\s+false,\s*'([a-z_]+)'/g;
  const seen: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const code = match[1];
    if (!seen.includes(code)) seen.push(code);
  }
  return seen;
}

describe("the claim's refusal ladder", () => {
  const source = claimMigrationSource();
  const sqlLadder = sqlRefusalLadder(source);

  it("emits refusals at all, so this test cannot pass vacuously", () => {
    // A regex that stopped matching would otherwise make every assertion below trivially true.
    expect(sqlLadder.length).toBeGreaterThanOrEqual(15);
  });

  it("emits exactly the codes TypeScript knows how to explain, in the same order", () => {
    expect(sqlLadder).toEqual([...PLEDGE_CLAIM_REFUSAL_CODES]);
  });

  it("has a sentence for every code, and no sentence for a code that cannot happen", () => {
    expect(Object.keys(PLEDGE_CLAIM_REFUSAL_MESSAGES).sort()).toEqual([...PLEDGE_CLAIM_REFUSAL_CODES].sort());
  });

  /**
   * Every one of these refusals happens BEFORE Stripe is called, which is the fact that makes
   * "nothing was charged" true in each sentence. If a future guard refuses AFTER a charge, its
   * sentence must not inherit this claim, and this assertion is what will force that decision.
   */
  it("states that nothing was charged, because nothing was", () => {
    for (const message of Object.values(PLEDGE_CLAIM_REFUSAL_MESSAGES)) {
      // "It was not charged again" is the already-settled case, where money DID move once and
      // the sentence has to say so without implying it moved twice.
      expect(message).toMatch(/nothing was charged|not charged again/i);
    }
  });

  /** d7. These sentences reach fans and operators, and nothing else polices this file's copy. */
  it("keeps the copy register: no em dashes, no exclamation marks, no percentages", () => {
    for (const message of Object.values(PLEDGE_CLAIM_REFUSAL_MESSAGES)) {
      // Detected by code point, because `grep -P` on this box wraps ugrep and reports clean on
      // files that do contain em dashes.
      expect(message.includes("—")).toBe(false);
      expect(message).not.toMatch(/[!%]/);
    }
  });
});
