import type { NextApiRequest, NextApiResponse } from "next";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { AdminMilestoneTemplateSchema } from "@/schemas/adminHub";
import { DEFAULT_MILESTONE_TEMPLATES, MILESTONE_RULES, validateTemplateTokens } from "@/constants/milestone_registry";
import type { AdminMilestoneTemplate } from "@/components/admin/milestones/types";
import type { ApiResponse } from "@/types/api";

/**
 * GET /api/v2/admin/milestones/templates  → the default text for every rule
 * PUT /api/v2/admin/milestones/templates  → { ruleKey, template }
 *
 * WHY THE TOKENS ARE CHECKED HERE, the same reason
 * `/api/v2/admin/hub/milestone-override` checks them: `resolveMilestoneTemplate`
 * replaces an unknown `{{token}}` with the empty string, so a typo does not
 * throw — it posts a sentence with a hole in it, unattended, and nothing
 * downstream can tell that from a deliberate blank.
 *
 * `milestone_templates_one_default_uidx` allows exactly one default per rule, so
 * this reads then writes rather than upserting: an INSERT on a rule that already
 * has one would be a 23505, and PostgREST's `onConflict` cannot name a partial
 * index.
 *
 * Only the DEFAULT is editable here. Alternates (the rows Task 2 copied out of
 * the legacy table) are left alone: this tab governs what posts, and a per-page
 * exception is the hub's own override, not a global setting.
 */

interface TemplateRow {
  id: string;
  rule_key: string;
  template: string;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["GET", "PUT"],
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
  });
  if (!gate) return;

  const table = () =>
    gate.serviceClient.from("milestone_templates") as unknown as {
      select: (c: string) => {
        eq: (c: string, v: unknown) => {
          eq: (c: string, v: unknown) => { maybeSingle: () => Promise<{ data: unknown; error: unknown }> };
        } & Promise<{ data: unknown; error: unknown }>;
      } & Promise<{ data: unknown; error: unknown }>;
      update: (v: Record<string, unknown>) => { eq: (c: string, v: string) => Promise<{ error: unknown }> };
      insert: (v: Record<string, unknown>) => Promise<{ error: unknown }>;
    };

  if (req.method === "GET") {
    try {
      // is_default ONLY. Task 2 copied the legacy templates in as ALTERNATES
      // under nomination.votes, so an unfiltered read can hand the editor an
      // alternate labelled "Default text" — and Save then writes it over the
      // real default. The poster reads the default row, so the editor has to.
      const { data, error } = await table().select("id,rule_key,template").eq("is_default", true);
      if (error) {
        console.error("[admin/milestones/templates] read failed:", error);
        return res.status(500).json(errorResponse("read_failed", "Could not load the milestone templates."));
      }
      const byKey = new Map(((data ?? []) as TemplateRow[]).map((r) => [r.rule_key, r.template]));
      const templates: AdminMilestoneTemplate[] = MILESTONE_RULES.map((rule) => ({
        ruleKey: rule.key,
        // A rule with no row yet falls back to the registry, because that IS
        // what the poster would use — an empty editor would suggest the rule
        // posts nothing.
        template: byKey.get(rule.key) ?? DEFAULT_MILESTONE_TEMPLATES[rule.key],
        registryDefault: DEFAULT_MILESTONE_TEMPLATES[rule.key],
      }));
      return res.status(200).json(successResponse({ templates }));
    } catch (error) {
      console.error("[admin/milestones/templates] GET error:", error);
      return res.status(500).json(errorResponse("read_failed", "Could not load the milestone templates."));
    }
  }

  const parsed = AdminMilestoneTemplateSchema.safeParse(req.body);
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some((i) => i.message.includes("at most"));
    return res
      .status(400)
      .json(
        errorResponse(
          "invalid_body",
          tooLong
            ? "A template is capped at 2000 characters."
            : "That template could not be read. It needs at least some text.",
        ),
      );
  }
  const { ruleKey, template } = parsed.data;

  const check = validateTemplateTokens(ruleKey, template);
  if (!check.ok) {
    return res
      .status(400)
      .json(errorResponse("unknown_token", check.unknown.map((t) => `Unknown token {{${t}}} for this rule.`).join(" ")));
  }

  try {
    const { data: existing, error: readError } = await table()
      .select("id,rule_key,template")
      .eq("rule_key", ruleKey)
      .eq("is_default", true)
      .maybeSingle();
    if (readError) {
      console.error("[admin/milestones/templates] read failed:", readError);
      return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
    }

    const row = (existing as TemplateRow | null) ?? null;
    const { error: writeError } = row
      ? await table().update({ template }).eq("id", row.id)
      : await table().insert({
          rule_key: ruleKey,
          name: MILESTONE_RULES.find((r) => r.key === ruleKey)?.label ?? ruleKey,
          template,
          is_default: true,
          enabled: true,
        });

    if (writeError) {
      console.error("[admin/milestones/templates] write failed:", writeError);
      return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
    }

    return res.status(200).json(successResponse({ ruleKey, template }, "Saved."));
  } catch (error) {
    console.error("[admin/milestones/templates] PUT error:", error);
    return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
  }
}
