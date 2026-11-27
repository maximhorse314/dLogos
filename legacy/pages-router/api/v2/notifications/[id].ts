import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getDeepAuthUserIds } from "@/utils/authServer";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["PATCH", "OPTIONS"],
    requireAuth: true,
  });

  if (
    !securityCheck ||
    !("success" in securityCheck) ||
    !securityCheck.success
  ) {
    return res.status(401).json(errorResponse("Authentication failed"));
  }

  if (req.method !== "PATCH") {
    return res
      .status(405)
      .json(errorResponse(`Method ${req.method} Not Allowed`));
  }

  const rawId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  const numericId = rawId ? Number.parseInt(rawId, 10) : NaN;
  if (!rawId || Number.isNaN(numericId)) {
    return res.status(400).json(errorResponse("Missing or invalid id"));
  }

  let supabaseUserId: string | undefined;
  try {
    ({ supabaseUserId } = await getDeepAuthUserIds(req));
  } catch {
    return res.status(401).json(errorResponse("Not authenticated"));
  }

  if (!supabaseUserId) {
    return res.status(404).json(errorResponse("Notification not found"));
  }

  const read = req.body?.read === true;

  const supabase = createBackendSupabaseClient(req);

  // RLS UPDATE policy restricts to "to" = auth.uid(); the second .eq("to", ...)
  // is belt-and-suspenders so a leaked client token can't mark someone else's
  // row read.
  const { data, error } = await supabase
    .from("notifications")
    .update({ read, read_at: read ? new Date().toISOString() : null })
    .eq("id", numericId)
    .eq("to", supabaseUserId)
    .select("id");

  if (error) {
    console.error("[notifications/[id]] update failed", error);
    return res.status(500).json(errorResponse("notification_update_failed", "Couldn't update the notification. Please try again."));
  }
  if (!data || data.length === 0) {
    return res.status(404).json(errorResponse("Notification not found"));
  }

  return res.status(200).json(successResponse({ id: numericId, read }));
}
