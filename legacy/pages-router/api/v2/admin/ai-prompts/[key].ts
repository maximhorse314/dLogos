// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/ai-prompts/[key] 404s. Its logic lives in services/aiPrompts/admin getAdminPrompt and saveAdminPrompt, called in process by adminPromptAction and saveAdminPromptAction (app/_shared/admin/seedingActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/lib/api/adminGate";
import { getActivePromptByKey, upsertActivePrompt } from "@/services/aiPrompts/promptAdminService";
import { PROVIDER_NAMES } from "@/constants/providers";

const UpdateSchema = z
  .object({
    system_prompt: z.string().nullable().optional(),
    user_prompt: z.string().nullable().optional(),
    // Derived from the canonical set, so a provider added there is accepted here
    // without a second list to remember.
    provider: z.enum(PROVIDER_NAMES).optional(),
    model: z.string().nullable().optional(),
    model_params: z.record(z.unknown()).optional(),
    tools: z.unknown().optional(),
    description: z.string().nullable().optional(),
  })
  .strict();

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET", "PUT"] });
  if (!gate) return;

  const key = typeof req.query.key === "string" ? req.query.key : "";
  if (!key) {
    res.status(400).json(errorResponse("key is required"));
    return;
  }

  try {
    if (req.method === "GET") {
      const row = await getActivePromptByKey(gate.serviceClient, key);
      if (!row) {
        res.status(404).json(errorResponse(`No active prompt for key: ${key}`));
        return;
      }
      res.status(200).json(successResponse(row));
      return;
    }

    // PUT
    const parsed = UpdateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));
      return;
    }
    // Upsert: updates the active row in place, or creates it if the key has no row
    // yet (so an admin can author a brand-new prompt from the editor).
    const row = await upsertActivePrompt(gate.serviceClient, key, parsed.data);
    res.status(200).json(successResponse(row));
  } catch (err) {
    console.error("[admin/ai-prompts/[key]] request failed", err);
    res.status(500).json(errorResponse("ai_prompt_request_failed", "Couldn't complete the prompt request. Please try again."));
  }
}
