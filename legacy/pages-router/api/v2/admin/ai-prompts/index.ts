// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/ai-prompts 404s. Its logic lives in services/aiPrompts/admin listAdminPrompts, called in process by adminPromptsAction (app/_shared/admin/seedingActions.ts). See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireHubAccess, ANY_PODCAST } from "@/lib/api/adminGate";
import { listActivePrompts } from "@/services/aiPrompts/promptAdminService";

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  // Read-only, so podcast managers too: Seed's Configure step and Manage's
  // "Paste from AI" show the active prompts. Editing one ([key].ts PUT) changes
  // it for every podcast and stays dLogos-admin-only.
  const gate = await requireHubAccess(req, res, { allowedMethods: ["GET"], podcastId: () => ANY_PODCAST });
  if (!gate) return;
  try {
    const rows = await listActivePrompts(gate.serviceClient);
    res.status(200).json(successResponse(rows));
  } catch (err) {
    console.error("[admin/ai-prompts] list failed", err);
    res.status(500).json(errorResponse("ai_prompts_list_failed", "Couldn't load prompts. Please try again."));
  }
}
