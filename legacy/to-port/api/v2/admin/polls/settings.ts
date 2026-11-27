import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { getDb } from "@/db/client";
import {
  DEFAULT_POLLS_SETTINGS,
  POLLS_SETTINGS_KEY,
  PollsSettingsSchema,
  getPollsSettings,
} from "@/services/appConfig";

/**
 * GET / PUT /api/v2/admin/polls/settings
 *
 * One `app_configs` row of validated JSON. The PUT re-validates with the same
 * zod schema the reader uses, so a malformed save is rejected here rather than
 * silently resolving to "generation disabled" at the next run.
 */
async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET", "PUT"] });
  if (!gate) return;

  try {
    if (req.method === "GET") {
      const settings = await getPollsSettings(await getDb());
      return res.status(200).json(successResponse({ settings, defaults: DEFAULT_POLLS_SETTINGS }));
    }

    const parsed = PollsSettingsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res
        .status(400)
        .json(
          errorResponse(
            `invalid_settings: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`,
            "Those settings aren't valid.",
          ),
        );
    }

    const { error } = await gate.serviceClient
      .from("app_configs")
      .upsert({ key: POLLS_SETTINGS_KEY, value: JSON.stringify(parsed.data) }, { onConflict: "key" });
    if (error) throw new Error(error.message);

    return res.status(200).json(successResponse({ settings: parsed.data }, "Poll settings saved."));
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error("[admin/polls] settings failed:", detail);
    return res.status(500).json(errorResponse("settings_failed", "Couldn't save poll settings."));
  }
}

export default handler;
