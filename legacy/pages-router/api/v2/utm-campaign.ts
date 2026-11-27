// DEPRECATED (architecture v2, 2026-10-12): no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { UtmCampaign, DEFAULT_CAMPAIGN } from "@/utils/utm";

const AIRTABLE_BASE_ID = process.env.AIRTABLE_DLOGOSSS_BASE_ID;
const AIRTABLE_TABLE_ID = process.env.AIRTABLE_MARKETING_CAMPAIGNS_TABLE_ID;

async function fetchCampaignsFromAirtable(): Promise<UtmCampaign[]> {
  const airtableApiKey = process.env.AIRTABLE_API_KEY;
  if (!airtableApiKey) {
    console.warn("AIRTABLE_API_KEY is not set; using default campaign");
    return [DEFAULT_CAMPAIGN];
  }

  if (!AIRTABLE_BASE_ID || !AIRTABLE_TABLE_ID) {
    console.warn("Airtable Base/Table ID envs are not set; using default campaign");
    return [DEFAULT_CAMPAIGN];
  }

  try {
    const today = new Date().toISOString().split("T")[0];
    // active campaign must have the "In progress status, and current date must be within the campaign's start and end dates"
    const filterFormula = `AND({Status} = 'In progress', IS_BEFORE({Start Date}, '${today}'), IS_AFTER({End Date}, '${today}'))`;
    const url = `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${AIRTABLE_TABLE_ID}?filterByFormula=${encodeURIComponent(filterFormula)}&maxRecords=1`;

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${airtableApiKey}`,
        "Content-Type": "application/json",
      },
    });

    if (!response.ok) throw new Error(`Airtable API error: ${response.status}`);
    const json = await response.json();
    const campaigns = json?.records;
    return campaigns;
  } catch (e) {
    console.error("Error fetching campaign from Airtable:", e);
    return [DEFAULT_CAMPAIGN];
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<UtmCampaign[]>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  try {
    const campaigns = await fetchCampaignsFromAirtable();
    return res.status(200).json(successResponse(campaigns));
  } catch (e) {
    console.error("UTM Campaign API error:", e);
    return res.status(500).json(errorResponse("Failed to fetch campaign"));
  }
}


