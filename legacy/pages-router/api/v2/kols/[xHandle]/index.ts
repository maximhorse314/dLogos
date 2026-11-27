// DEPRECATED (architecture v2, 2026-10-12): no caller left (its only hook is imported by nothing). Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { GetKOLByXHandleSchema } from "@/schemas/kol";
import { KOL } from "@/interfaces/kol";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ kol: KOL }>>
) {
  if (req.method !== "GET") {
    return res.status(405).json(
      errorResponse("Method not allowed")
    );
  }

  // Apply public read API security
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  try {
    // Validate and parse query parameters
    const validationResult = GetKOLByXHandleSchema.safeParse(req.query);

    if (!validationResult.success) {
      return res.status(400).json(
        errorResponse(`Invalid query parameters: ${validationResult.error.message}`)
      );
    }

    const { xHandle } = validationResult.data;

    // Call the RPC function to get single KOL by x_handle
    // Note: Function was renamed from get_kol_by_x_handle to get_user_by_x_handle in migration 20251124174622
    const { data: kolData, error } = await supabase
      .rpc("get_user_by_x_handle", {
        p_x_handle: xHandle,
      });

    if (error) {
      console.error("Error fetching KOL:", error);
      return res.status(500).json(
        errorResponse("Failed to fetch KOL")
      );
    }

    // Check if KOL was found
    if (!kolData || kolData.length === 0) {
      return res.status(404).json(
        errorResponse("KOL not found")
      );
    }

    const kol = kolData[0] as KOL;

    return res.status(200).json(
      successResponse({
        kol,
      })
    );
  } catch (error) {
    console.error("Unexpected error in KOL API:", error);
    return res.status(500).json(
      errorResponse("Internal server error")
    );
  }
}
