// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/hub/milestone-override 404s. Its logic lives in services/milestones saveMilestoneOverride, called in process by saveMilestoneOverrideAction (app/_shared/admin/milestoneActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { requireAdmin } from "@/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { validateTemplateTokens } from "@/constants/milestone_registry";
import { HubMilestoneOverrideSchema } from "@/schemas/adminHub";
import type { ApiResponse } from "@/types/api";

/**
 * PUT /api/v2/admin/hub/milestone-override
 *   { kind, podcastId?, profileId?, ruleKey, override?, muted? }
 *
 * Mute one milestone rule for one page, or give it its own text.
 *
 * WHY THE TOKENS ARE CHECKED HERE and nowhere else: `resolveMilestoneTemplate`
 * replaces an unknown `{{token}}` with the empty string, so a typo does not
 * throw — it posts a sentence with a hole in it, at 04:20, to the public
 * account, and nothing downstream can tell that from a deliberate blank. The
 * save is the last moment a person is present to be told.
 *
 * A PATCH, NOT A REPLACEMENT. The hub's mute switch and its text editor are two
 * controls over one row; whichever one saves must not reset the other's field.
 * `override: null` (or blank) is the editor's "back to the default template".
 *
 * The unique index is over COALESCEd uuids, which PostgREST's `onConflict`
 * cannot name, so this reads then writes rather than upserting (the same shape
 * `custom_share_templates` uses).
 *
 * IT CANNOT POST ANYTHING. Unmuting a rule makes the NEXT detected milestone
 * eligible; it does not release the pending backlog, which is the flip route's
 * business (and the flip baselines it).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, {
    allowedMethods: ["PUT"],
    rateLimit: { maxRequests: 30, windowMs: 60_000 },
  });
  if (!gate) return;

  const parsed = HubMilestoneOverrideSchema.safeParse(req.body);
  if (!parsed.success) {
    // A rule that belongs to another kind of page gets its own answer: the body
    // is perfectly readable, it just names a rule this page's poster would never
    // look up, so the row would be a mute that silently does nothing.
    const wrongKind = parsed.error.issues.some((i) => i.message === "rule does not belong to this kind");
    return res
      .status(400)
      .json(
        errorResponse(
          wrongKind ? "wrong_kind" : "invalid_body",
          wrongKind
            ? "That rule does not belong to this page."
            : "Those milestone settings could not be read. Reload and try again.",
        ),
      );
  }

  const { ruleKey, override, muted, ...ref } = parsed.data;
  // Blank is not a template, it is a reset — and storing "" would make the
  // poster render an empty post rather than fall back to the default.
  const trimmed = typeof override === "string" ? override.trim() : override;
  const nextOverride = trimmed ? trimmed : override === undefined ? undefined : null;

  if (typeof nextOverride === "string") {
    const check = validateTemplateTokens(ruleKey, nextOverride);
    if (!check.ok) {
      return res
        .status(400)
        .json(
          errorResponse(
            "unknown_token",
            check.unknown.map((t) => `Unknown token {{${t}}} for this rule.`).join(" "),
          ),
        );
    }
  }

  try {
    let existing = gate.serviceClient
      .from("milestone_entity_overrides")
      .select("id, template_override, muted")
      .eq("rule_key", ruleKey)
      .eq("entity_type", ref.kind);
    existing = ref.podcastId ? existing.eq("podcast_id", ref.podcastId) : existing.is("podcast_id", null);
    existing = ref.profileId ? existing.eq("profile_id", ref.profileId) : existing.is("profile_id", null);

    const { data: row, error: readError } = await existing.maybeSingle();
    if (readError) {
      console.error("[admin/hub/milestone-override] read failed:", readError);
      return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
    }

    const current = row as { id: string; template_override: string | null; muted: boolean } | null;
    const values = {
      template_override: nextOverride === undefined ? current?.template_override ?? null : nextOverride,
      muted: muted === undefined ? current?.muted ?? false : muted,
      // From the GATE. A body-supplied editor would be a lie about who muted a
      // rule, and this row is the only record of it.
      updated_by: gate.adminEmail,
    };

    const { error: writeError } = current
      ? await gate.serviceClient.from("milestone_entity_overrides").update(values).eq("id", current.id)
      : await gate.serviceClient.from("milestone_entity_overrides").insert({
          rule_key: ruleKey,
          entity_type: ref.kind,
          podcast_id: ref.podcastId ?? null,
          profile_id: ref.profileId ?? null,
          ...values,
        });

    if (writeError) {
      console.error("[admin/hub/milestone-override] write failed:", writeError);
      return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
    }

    return res
      .status(200)
      .json(successResponse({ ruleKey, override: values.template_override, muted: values.muted }, "Saved."));
  } catch (error) {
    console.error("[admin/hub/milestone-override] PUT error:", error);
    return res.status(500).json(errorResponse("save_failed", "That did not save. Try again."));
  }
}
