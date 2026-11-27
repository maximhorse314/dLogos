import type { NextApiRequest, NextApiResponse } from "next";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { AdminMilestoneRuleSchema, MILESTONE_LADDER_MAX_RUNGS } from "@/schemas/adminHub";
import { MILESTONE_RULES } from "@/constants/milestone_registry";
import type { AdminMilestoneRule } from "@/components/admin/milestones/types";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/admin/milestones/rules  → every registry rule, DB half merged in
 * PUT /api/v2/admin/milestones/rules  → { ruleKey, enabled?, ladder? }
 *
 * THE SAVE THAT NEEDS EXPLAINING is the ladder. Adding "200" to the vote ladder
 * is a statement about the FUTURE, but every nomination already over 200 has
 * passed that rung in the past. The nightly reconcile calls
 * `milestone_backfill_ladders('pending')`, so left alone it would find those
 * rungs, decide they are news, and post the lot at 04:20.
 *
 * So a ladder edit calls `milestone_backfill_ladders('baseline', ARRAY[key])`
 * IMMEDIATELY AFTER the write: the already-passed rungs land as history before
 * anything can mistake them for news, and the genuinely new crossings that
 * follow post normally. (The function is idempotent, and it independently
 * baselines any rung at or below one already recorded whatever status it is
 * asked for — calling it here is what makes the new rung land NOW rather than
 * as a surprise overnight.)
 *
 * SWITCHING A LADDER RULE BACK ON needs the same treatment for the same reason:
 * the backfill only touches ENABLED rules, so everything the rule slept through
 * is invisible to it until the moment it wakes, at which point the nightly
 * sweep would queue all of it as pending.
 *
 * Turning a rule OFF baselines nothing — a rule that cannot fire has no backlog
 * to write off.
 */

interface RuleRow {
  rule_key: string;
  enabled: boolean | null;
  ladder: number[] | null;
  cadence: string | null;
}

/** The registry is the rule list; the DB holds only the editable half. */
function merge(rows: RuleRow[]): AdminMilestoneRule[] {
  const byKey = new Map(rows.map((r) => [r.rule_key, r]));
  return MILESTONE_RULES.map((rule) => {
    const row = byKey.get(rule.key);
    return {
      ruleKey: rule.key,
      entity: rule.entity,
      label: rule.label,
      // Straight from the registry. It is the momentum rules' own description
      // that says they fire again each week the level holds, which is what
      // stops a run of them reading as the same post going out twice.
      description: rule.description,
      trigger: rule.trigger.kind,
      // A rule with no DB row yet reads as its registry default rather than as
      // disabled: a seed that has not landed is not an admin's decision.
      enabled: row ? row.enabled !== false : rule.enabledByDefault,
      ladder: row ? row.ladder : rule.trigger.kind === "ladder" ? [...rule.trigger.defaults] : null,
      cadence: row?.cadence ?? (rule.trigger.kind === "cadence" ? rule.trigger.every : null),
      singleRung: rule.key === "podcast.new_nomination",
      variables: [...rule.variables],
    };
  });
}

const sameLadder = (a: number[] | null, b: number[] | null): boolean =>
  a === null || b === null ? a === b : a.length === b.length && a.every((v, i) => v === b[i]);

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["GET", "PUT"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!gate) return;

  const client = gate.serviceClient as unknown as {
    from: (t: string) => never;
    rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
  };
  const table = () =>
    client.from("milestone_rules") as unknown as {
      select: (c: string) => {
        eq: (c: string, v: string) => { maybeSingle: () => Promise<{ data: unknown; error: unknown }> };
      } & Promise<{ data: unknown; error: unknown }>;
      update: (v: Record<string, unknown>) => { eq: (c: string, v: string) => Promise<{ error: unknown }> };
    };

  if (req.method === "GET") {
    try {
      const { data, error } = await table().select("rule_key,enabled,ladder,cadence");
      if (error) {
        console.error("[admin/milestones/rules] read failed:", error);
        return res.status(500).json(errorResponse("read_failed", "Could not load the milestone rules."));
      }
      return res.status(200).json(successResponse({ rules: merge((data ?? []) as RuleRow[]) }));
    } catch (error) {
      console.error("[admin/milestones/rules] GET error:", error);
      return res.status(500).json(errorResponse("read_failed", "Could not load the milestone rules."));
    }
  }

  const parsed = AdminMilestoneRuleSchema.safeParse(req.body);
  if (!parsed.success) {
    // Each refusal answers the thing the admin actually did, because "invalid"
    // over a ladder editor is a message nobody can act on.
    const issues = parsed.error.issues.map((i) => i.message);
    const message = issues.includes("single rung only")
      ? "This rule fires when a new guest reaches their first N votes, so it takes one rung only. A second would have the same guest announced as new twice."
      : issues.includes("rule has no ladder")
        ? "This rule has no ladder. It fires on an event, not on a number."
        : issues.includes("ladder cannot be empty")
          ? "A ladder needs at least one rung. To stop this rule firing, switch it off."
          : issues.some((m) => m.includes("greater than") || m.includes("integer") || m.includes("Number"))
            ? "Rungs must be whole numbers above zero."
            : issues.some((m) => m.includes("at most"))
              ? `A ladder takes at most ${MILESTONE_LADDER_MAX_RUNGS} rungs.`
              : "Those rule settings could not be read. Reload and try again.";
    return res.status(400).json(errorResponse("invalid_body", message));
  }

  const { ruleKey, enabled, ladder } = parsed.data;

  try {
    const { data: current, error: readError } = await table().select("rule_key,enabled,ladder,cadence").eq("rule_key", ruleKey).maybeSingle();
    if (readError) {
      console.error("[admin/milestones/rules] read failed:", readError);
      return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
    }
    const row = (current as RuleRow | null) ?? null;
    if (!row) {
      // Every rule is seeded by 20260820100001, so a missing row means the
      // registry moved without its migration — say so rather than inserting a
      // row whose entity_type this route would have to guess.
      return res.status(404).json(errorResponse("unknown_rule", "That rule has no row yet. It needs a migration before it can be edited."));
    }

    const values: Record<string, unknown> = {};
    if (enabled !== undefined) values.enabled = enabled;
    if (ladder !== undefined) values.ladder = ladder;
    if (Object.keys(values).length === 0) {
      return res.status(400).json(errorResponse("invalid_body", "Nothing to change."));
    }

    const { error: writeError } = await table().update(values).eq("rule_key", ruleKey);
    if (writeError) {
      console.error("[admin/milestones/rules] write failed:", writeError);
      return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
    }

    const ladderChanged = ladder !== undefined && !sameLadder(ladder, row.ladder);
    const switchedOn = enabled === true && row.enabled === false;
    let baselined = 0;
    if (ladderChanged || switchedOn) {
      // AFTER the write, deliberately: run before it and the backfill reads the
      // old ladder and records nothing for the rung just added.
      const { data, error: rpcError } = await client.rpc("milestone_backfill_ladders", {
        p_status: "baseline",
        p_rule_keys: [ruleKey],
      });
      if (rpcError) {
        // The ladder IS saved. Failing the whole request would tell the admin
        // nothing changed, which is false and invites a retry that changes
        // nothing either. Report the half that did not happen instead.
        console.error("[admin/milestones/rules] backfill failed:", rpcError);
        return res
          .status(200)
          .json(
            successResponse(
              { ruleKey, enabled: values.enabled ?? row.enabled, ladder: values.ladder ?? row.ladder, baselined: null },
              "Saved, but the already-passed rungs could not be recorded as history. Tell an engineer before the nightly sweep runs.",
            ),
          );
      }
      baselined = Number(data ?? 0);
    }

    const message = baselined > 0
      ? `Saved. ${baselined} rung${baselined === 1 ? "" : "s"} already passed were recorded as history, not queued to post.`
      : "Saved.";
    return res
      .status(200)
      .json(successResponse({ ruleKey, enabled: values.enabled ?? row.enabled, ladder: values.ladder ?? row.ladder, baselined }, message));
  } catch (error) {
    console.error("[admin/milestones/rules] PUT error:", error);
    return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
  }
}
