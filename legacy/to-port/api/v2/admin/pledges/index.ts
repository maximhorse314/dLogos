import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { mapPledgeRowToContract } from "@/lib/pledging/server";
import type { PledgeContract } from "@/interfaces/pledge";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PledgeContract[] | null>>
) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["GET"] });
  if (!gate) return;

  try {
    const { data, error } = await gate.serviceClient
      .from("podcast_pledges")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      throw error;
    }

    return res.status(200).json(successResponse((data ?? []).map((row) => mapPledgeRowToContract(row))));
  } catch (error) {
    console.error("Failed to fetch admin pledges:", error);
    return res
      .status(500)
      .json(errorResponse("admin_pledges_read_failed", "We could not load the pledges just now."));
  }
}
