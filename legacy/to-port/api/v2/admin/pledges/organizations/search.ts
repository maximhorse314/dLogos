import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { searchNonprofits, type EveryOrgNonprofit } from "@/services/pledges/everyOrg";

/**
 * Admin-only proxy for every.org's nonprofit search endpoint.
 *
 * Keeps the every.org API key server-side. Admins hit this route from the
 * "Add from every.org" panel in the admin orgs tab; we forward the query,
 * return the normalized results.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ results: EveryOrgNonprofit[] } | null>>
) {
  const gate = await requirePledgeAdmin(req, res, {
    allowedMethods: ["GET"],
    rateLimit: { maxRequests: 60, windowMs: 60000 },
  });
  if (!gate) return;

  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!q) {
    return res.status(200).json(successResponse({ results: [] }));
  }

  const takeParam = typeof req.query.take === "string" ? parseInt(req.query.take, 10) : NaN;
  const take = Number.isFinite(takeParam) ? takeParam : 10;

  const causesParam = typeof req.query.causes === "string" ? req.query.causes : "";
  const causes = causesParam
    ? causesParam.split(",").map((c) => c.trim()).filter(Boolean)
    : undefined;

  try {
    const results = await searchNonprofits(q, { take, causes });
    return res.status(200).json(successResponse({ results }));
  } catch (error) {
    console.error("every.org search failed:", error);
    return res.status(502).json(
      errorResponse("every_org_search_failed", "Couldn't search every.org. Please try again.")
    );
  }
}
