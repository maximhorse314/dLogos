import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { markSendLaterDisbursed } from "@/services/pledges";
import { getDb } from "@/db/client";

const SendLaterDisburseSchema = z.object({
  organization_id: z.string().uuid("organization_id must be a UUID"),
  nomination_key: z.string().includes("::", { message: "nomination_key must be in 'podcast_id::x_handle' format" }),
  reference: z.string().trim().min(3, "Reference number is required (ACH trace, check number, etc.)").max(200),
});

/**
 * POST /api/v2/admin/pledges/disbursements/send-later
 *
 * Admin records that dLogos sent the ACH/check for every pending send-later
 * pledge tied to a specific (nomination, org) pair. Body:
 * { organization_id, nomination_key, reference }.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ updated_count: number; pledge_ids: string[] } | null>>
) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;

  const validation = SendLaterDisburseSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json(errorResponse(validation.error.issues.map((i) => i.message).join(", ")));
  }

  try {
    const result = await markSendLaterDisbursed(await getDb(), {
      organizationId: validation.data.organization_id,
      nominationKey: validation.data.nomination_key,
      reference: validation.data.reference,
      actorId: gate.adminProfileId,
    });
    return res.status(200).json(
      successResponse({
        updated_count: result.updatedCount,
        pledge_ids: result.pledgeIds,
      })
    );
  } catch (error) {
    console.error("Failed to mark send-later disbursement:", error);
    return res
      .status(500)
      .json(errorResponse("disbursement_mark_failed", "Couldn't mark the disbursement. Please try again."));
  }
}
