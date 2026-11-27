import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { getDb } from "@/db/client";
import { getPollsSettings, getSeedingGuardrails } from "@/services/appConfig";
import { submitPollsGenerate } from "@/services/opsRunner";

/**
 * POST /api/v2/admin/polls/generate — the "Run now" button.
 *
 * The route is the chokepoint that decides whether the worker is called at all
 * and whether it runs against a real model, exactly as the seed route does. The
 * browser never gets to make either call:
 *
 *   • `admin_management_disabled` blocks the request outright;
 *   • debug comes from the polls settings (default ON outside production), so a
 *     non-prod "Run now" costs nothing unless someone deliberately turned it off.
 */
const Body = z.object({
  count: z.number().int().min(1).max(20).optional(),
  subjectType: z.enum(["nomination", "speaker", "podcast"]).optional(),
  archetype: z.string().optional(),
});

async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;

  const parsed = Body.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json(errorResponse("invalid_body", "That request couldn't be read."));
  }

  try {
    const [guardrails, settings] = await Promise.all([
      getSeedingGuardrails(await getDb()),
      getPollsSettings(await getDb()),
    ]);

    if (guardrails.adminManagementDisabled) {
      return res
        .status(409)
        .json(
          errorResponse(
            "admin_management_disabled",
            "Admin management is switched off in this environment.",
          ),
        );
    }

    const result = await submitPollsGenerate({
      count: parsed.data.count ?? settings.pollsPerRun,
      subjectType: parsed.data.subjectType,
      archetype: parsed.data.archetype,
      debug: settings.debugMode,
      requestedBy: gate.adminEmail,
    });

    return res.status(202).json(
      successResponse(
        { jobId: result.jobId, deduped: result.deduped, debug: settings.debugMode },
        settings.debugMode
          ? "Generating polls with fixtures. No model was called."
          : "Generating polls. This takes a minute.",
      ),
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error("[admin/polls] generate failed:", detail);
    return res
      .status(502)
      .json(errorResponse("generate_failed", "Couldn't reach the generator. Please try again."));
  }
}

export default handler;
