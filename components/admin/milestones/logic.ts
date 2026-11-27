import { MILESTONE_LADDER_MAX_RUNGS } from "@/schemas/adminHub";
import type { MilestoneRuleKey } from "@/constants/milestone_registry";

/**
 * The ladder editor's pure half.
 *
 * A ladder is typed as free text — "5, 10, 25" — so every failure it can have is
 * a typo an admin can fix, and each one gets its own sentence. The server
 * validates the same rules through zod and is the authority; this exists so the
 * admin is told before the round trip, not instead of it.
 */

export type LadderParse = { ok: true; ladder: number[] } | { ok: false; reason: string };

/**
 * SORTED AND DEDUPED, which is the same normalisation the server applies. Two
 * rungs at the same number are one rung, and an unsorted ladder saved as typed
 * would make what the DB holds depend on the order somebody happened to type.
 */
export function parseLadder(input: string, ruleKey?: MilestoneRuleKey): LadderParse {
  const parts = input
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (parts.length === 0) {
    // An empty ladder is not "off": the rule stays enabled and silently never
    // fires again. The switch beside it is how you turn a rule off.
    return { ok: false, reason: "A ladder needs at least one rung. To stop this rule firing, switch it off." };
  }

  const nums: number[] = [];
  for (const part of parts) {
    // Number("") is 0 and Number("5px") is NaN; the explicit shape test also
    // rejects "5.5" and "-5", which would pass a bare parseInt.
    if (!/^\d+$/.test(part)) {
      return { ok: false, reason: `"${part}" is not a whole number. Rungs are counts, separated by commas.` };
    }
    const n = Number(part);
    if (n <= 0) return { ok: false, reason: "Rungs must be above zero." };
    if (!Number.isSafeInteger(n)) return { ok: false, reason: `"${part}" is too large to be a rung.` };
    nums.push(n);
  }

  const ladder = Array.from(new Set(nums)).sort((a, b) => a - b);
  if (ladder.length > MILESTONE_LADDER_MAX_RUNGS) {
    return { ok: false, reason: `A ladder takes at most ${MILESTONE_LADDER_MAX_RUNGS} rungs. That is ${ladder.length}.` };
  }
  if (ruleKey === "podcast.new_nomination" && ladder.length !== 1) {
    return {
      ok: false,
      reason:
        "This rule fires when a new guest reaches their first N votes, so it takes one rung only. A second would have the same guest announced as new twice.",
    };
  }
  return { ok: true, ladder };
}

export function formatLadder(ladder: number[] | null): string {
  return (ladder ?? []).join(", ");
}

/** Whether a ladder edit would enqueue a backfill — used to warn before saving. */
export function ladderChanged(next: number[], current: number[] | null): boolean {
  const a = current ?? [];
  return a.length !== next.length || next.some((v, i) => v !== a[i]);
}
