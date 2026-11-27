import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { mintPartnerToken } from "@/services/partnerTokens";
import type { ApiResponse } from "@/types/api";

/**
 * Admin management of partner API tokens (the "API Tokens" dashboard tab).
 *
 * GET  - list tokens (hash never leaves the server; the list shows the
 *        display prefix) with a rolling-24h usage count per token.
 * POST - mint a token. The PLAINTEXT IS IN THIS RESPONSE AND NOWHERE ELSE -
 *        it is not stored, so it cannot be shown again.
 */

const CreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  daily_request_cap: z.number().int().min(1).max(1000).optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET", "POST"] });
  if (!gate) return;
  const { serviceClient, adminEmail } = gate;

  try {
    if (req.method === "GET") {
      const { data: tokens, error } = await serviceClient
        .from("partner_api_tokens")
        .select(
          "id, name, token_prefix, scopes, daily_request_cap, created_by, created_at, revoked_at, last_used_at"
        )
        .order("created_at", { ascending: false });
      if (error) throw error;

      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data: recent, error: recentError } = await serviceClient
        .from("partner_api_requests")
        .select("token_id")
        .gte("created_at", since);
      if (recentError) throw recentError;

      const usage: Record<string, number> = {};
      for (const row of recent ?? []) {
        usage[row.token_id] = (usage[row.token_id] ?? 0) + 1;
      }

      return res.status(200).json(
        successResponse({
          tokens: (tokens ?? []).map((t) => ({
            ...t,
            requests_24h: usage[t.id] ?? 0,
          })),
        })
      );
    }

    // POST
    const parsed = CreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json(errorResponse("invalid_body", "Token name is required (max 80 characters)."));
    }

    const { token, tokenHash, tokenPrefix } = mintPartnerToken();
    const { data: created, error: insertError } = await serviceClient
      .from("partner_api_tokens")
      .insert({
        name: parsed.data.name,
        token_hash: tokenHash,
        token_prefix: tokenPrefix,
        daily_request_cap: parsed.data.daily_request_cap ?? 25,
        created_by: adminEmail,
      })
      .select("id, name, token_prefix, daily_request_cap, created_at")
      .single();
    if (insertError) throw insertError;

    return res.status(201).json(
      successResponse(
        { ...created, token },
        "Token created. Copy it now - it will not be shown again."
      )
    );
  } catch (error) {
    console.error("[admin api-tokens] failed", error);
    return res
      .status(500)
      .json(errorResponse("internal_error", "Something went wrong. Please try again."));
  }
}
