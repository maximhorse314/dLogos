import type { NextApiRequest, NextApiResponse } from "next";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { fetchOrganizationSuggestions } from "@/services/pledges";
import { getDb } from "@/db/client";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["GET"] });
  if (!gate) return;

  try {
    const suggestions = await fetchOrganizationSuggestions(await getDb());
    return res.status(200).json(successResponse(suggestions));
  } catch (error) {
    console.error("Failed to fetch organization suggestions:", error);
    return res
      .status(500)
      .json(errorResponse("suggestions_read_failed", "We could not load the suggestions just now."));
  }
}
