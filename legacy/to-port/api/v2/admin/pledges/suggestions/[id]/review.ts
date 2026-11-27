import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { reviewOrganizationSuggestion } from "@/services/pledges";
import { getDb } from "@/db/client";

const ReviewSuggestionSchema = z.object({
  status: z.enum(["approved", "rejected"]),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;

  const suggestionId = req.query.id as string;
  if (!suggestionId) {
    return res
      .status(400)
      .json(errorResponse("suggestion_id_required", "We could not tell which suggestion this is for."));
  }

  const validation = ReviewSuggestionSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json(errorResponse(validation.error.issues.map((issue) => issue.message).join(", ")));
  }

  try {
    const suggestion = await reviewOrganizationSuggestion(await getDb(),
      suggestionId,
      validation.data.status,
      gate.adminProfileId
    );

    return res.status(200).json(successResponse(suggestion));
  } catch (error) {
    console.error("Failed to review organization suggestion:", error);
    return res
      .status(500)
      .json(errorResponse("suggestion_review_failed", "We could not record that review."));
  }
}
