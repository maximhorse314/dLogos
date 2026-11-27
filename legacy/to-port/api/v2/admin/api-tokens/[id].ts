import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import type { ApiResponse } from "@/types/api";

/**
 * DELETE /api/v2/admin/api-tokens/[id] - revoke a partner token.
 *
 * Revocation, not deletion: the row (and its request ledger) stays for
 * attribution; `revoked_at` is what the auth lookup filters on, so a revoked
 * token stops working on the next request. Idempotent - revoking twice is a
 * success both times.
 */

const IdSchema = z.object({ id: z.string().uuid() });

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["DELETE"] });
  if (!gate) return;

  const parsed = IdSchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json(errorResponse("invalid_id", "Invalid token id."));
  }

  try {
    const { data, error } = await gate.serviceClient
      .from("partner_api_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", parsed.data.id)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw error;

    // Not matched = already revoked or unknown id; distinguish for the admin.
    if (!data) {
      const { data: existing } = await gate.serviceClient
        .from("partner_api_tokens")
        .select("id")
        .eq("id", parsed.data.id)
        .maybeSingle();
      if (!existing) {
        return res.status(404).json(errorResponse("token_not_found", "Unknown token."));
      }
    }

    return res.status(200).json(successResponse({ id: parsed.data.id }, "Token revoked."));
  } catch (error) {
    console.error("[admin api-tokens revoke] failed", error);
    return res
      .status(500)
      .json(errorResponse("internal_error", "Something went wrong. Please try again."));
  }
}
