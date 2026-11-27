import { nextThreshold, type MilestoneRule } from "@/constants/milestone_registry";

/** Ladder position for one rule. `current === null` means the read did not answer: everything stays unknown. */
export function milestoneRuleState(rule: MilestoneRule, ladder: number[] | null, current: number | null, fired: number[]) {
  const usesLadder = rule.trigger.kind === "ladder";
  const effectiveLadder = usesLadder ? ladder ?? [...(rule.trigger as { defaults: readonly number[] }).defaults] : null;
  const firedAt = fired.length ? Math.max(...fired) : null;
  const nextAt = effectiveLadder && current !== null ? nextThreshold(effectiveLadder, current) : null;
  return { ladder: effectiveLadder, current, firedAt, nextAt };
}
