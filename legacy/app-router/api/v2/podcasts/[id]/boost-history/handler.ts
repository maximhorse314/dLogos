import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";
import { isUuid } from "@/utils/isUuid";

interface BoostHistoryItem {
  id: string;
  amount_cents: number;
  paid_at: string | null;
  display_name: string;
  avatar_url: string | null;
  /** Surfaced so the client can tag the current user's row with "You". */
  profile_id: string | null;
}

interface BoostHistoryResponse {
  boosts: BoostHistoryItem[];
}

const DEFAULT_LIMIT = 5;
// Matches get_nomination_page_boosting's own p_limit default (10) -- no
// caller of this route should need more than one page's worth of boosters.
const MAX_LIMIT = 10;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<BoostHistoryResponse | null>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const podcastId = req.query.id as string;
  const rawHandle = req.query.x_handle as string | undefined;
  const limitParam = Number(req.query.limit ?? DEFAULT_LIMIT);
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(1, Math.floor(limitParam)), MAX_LIMIT)
    : DEFAULT_LIMIT;

  if (!podcastId) return res.status(400).json(errorResponse("Podcast ID is required"));

  // Nominee identity: profile id is canonical (works for X-less nominees);
  // x_handle remains as the legacy lookup.
  const rawNomineeProfileId = req.query.nominee_profile_id as string | undefined;
  const nomineeProfileId = isUuid(rawNomineeProfileId) ? rawNomineeProfileId : null;
  if (rawNomineeProfileId && !nomineeProfileId) {
    return res.status(400).json(errorResponse("Invalid nominee_profile_id"));
  }
  const normalizedHandle = formatTwitterHandle(rawHandle ?? null);
  if (!nomineeProfileId && !normalizedHandle) {
    return res.status(400).json(errorResponse("nominee_profile_id or x_handle is required"));
  }

  const supabase = createBackendServiceRoleClient();
  const { data, error } = await supabase
    .from("nomination_boosts")
    .select("id, amount_cents, paid_at, profile_id, metadata, profiles:profile_id(first_name, last_name, image_url)")
    .eq("podcast_id", podcastId)
    .eq(
      nomineeProfileId ? "nominee_profile_id" : "x_handle",
      nomineeProfileId ?? (normalizedHandle as string)
    )
    .eq("status", "paid")
    .order("paid_at", { ascending: false })
    .limit(limit);

  if (error) {
    // Table missing on this env — degrade to empty list.
    if ((error as { code?: string }).code === "42P01" || (error as { code?: string }).code === "PGRST205") {
      return res.status(200).json(successResponse({ boosts: [] }));
    }
    console.error("Error fetching boost history:", error);
    return res.status(500).json(errorResponse("Failed to fetch boost history"));
  }

  type Row = {
    id: string;
    amount_cents: number;
    paid_at: string | null;
    profile_id: string | null;
    metadata: { booster_name?: string | null } | null;
    profiles:
      | { first_name: string | null; last_name: string | null; image_url: string | null }
      | { first_name: string | null; last_name: string | null; image_url: string | null }[]
      | null;
  };

  const boosts: BoostHistoryItem[] = (data as Row[] | null ?? []).map((row) => {
    const p = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    const first = p?.first_name?.trim() || "";
    const last = p?.last_name?.trim() || "";
    const fullName = [first, last].filter(Boolean).join(" ").trim();
    // Prefer the joined profile name; fall back to the name the booster typed
    // at checkout (stored on the boost) so soft / no-profile boosters aren't
    // shown as "Anonymous".
    const storedName = row.metadata?.booster_name?.trim() || "";
    const display = fullName || storedName || (row.profile_id ? "Supporter" : "Anonymous");
    return {
      id: row.id,
      amount_cents: row.amount_cents,
      paid_at: row.paid_at,
      display_name: display,
      avatar_url: p?.image_url ?? null,
      profile_id: row.profile_id,
    };
  });

  return res.status(200).json(successResponse({ boosts }));
}
