import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";
import { signerIdentityFilter } from "@/lib/nomination/hasSignedNomination";

interface BatchVoteStatusResponse {
  statuses: Record<string, boolean>;
}

const RequestSchema = z.object({
  nominations: z
    .array(
      z.object({
        podcastId: z.string().uuid("Invalid podcastId"),
        xHandle: z.string().min(1, "xHandle is required"),
      })
    )
    .max(50, "Maximum 50 nominations per request"),
  email: z.string().email().optional(),
});

const normalizeXHandle = (xHandle: string) =>
  xHandle.toLowerCase().replace(/^@/, "");

const nominationKey = (podcastId: string, xHandle: string) =>
  `${podcastId}:${normalizeXHandle(xHandle)}`;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<BatchVoteStatusResponse>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) {
    return;
  }

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));
  }

  const parsedBody = RequestSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid request body: ${parsedBody.error.message}`));
  }

  const normalizedNominations = parsedBody.data.nominations.map((nomination) => ({
    podcastId: nomination.podcastId,
    xHandle: normalizeXHandle(nomination.xHandle),
  }));

  const uniqueNominations = Array.from(
    new Map(
      normalizedNominations.map((nomination) => [
        nominationKey(nomination.podcastId, nomination.xHandle),
        nomination,
      ])
    ).values()
  );

  const statuses: Record<string, boolean> = {};
  for (const nomination of uniqueNominations) {
    statuses[nominationKey(nomination.podcastId, nomination.xHandle)] = false;
  }

  if (!parsedBody.data.email || uniqueNominations.length === 0) {
    return res.status(200).json(successResponse({ statuses }));
  }

  const supabase = createBackendSupabaseClient(req);
  const podcastIds = Array.from(
    new Set(uniqueNominations.map((nomination) => nomination.podcastId))
  );
  // DB stores @-prefixed handles
  const xHandlesForQuery = Array.from(
    new Set(uniqueNominations.map((nomination) => formatTwitterHandle(nomination.xHandle)!))
  );
  const requestedNominationKeys = new Set(
    uniqueNominations.map((nomination) =>
      nominationKey(nomination.podcastId, nomination.xHandle)
    )
  );

  // The SIGNER axis goes through the shared identity filter (S10), so the two
  // batch routes and P5-R2's vote gate answer "who signed" from one definition.
  // `{ email }` only: identical SQL to before, because widening a live
  // vote-status read would change which nominations report as voted.
  const signerFilter = signerIdentityFilter({ email: parsedBody.data.email });
  let signatureQuery = supabase
    .from("nomination_signatures")
    .select("podcast_id, x_handle")
    .in("podcast_id", podcastIds)
    .in("x_handle", xHandlesForQuery);
  signatureQuery =
    signerFilter.kind === "or"
      ? signatureQuery.or(signerFilter.filters)
      : signatureQuery.eq(signerFilter.column, signerFilter.value);

  const { data: signatures, error } = await signatureQuery;

  if (error) {
    console.error("Error fetching batch vote status:", error);
    return res
      .status(500)
      .json(errorResponse("fetch_vote_status_failed", "Couldn't fetch vote status. Please try again."));
  }

  for (const signature of signatures || []) {
    const key = nominationKey(signature.podcast_id, signature.x_handle);
    if (requestedNominationKeys.has(key)) {
      statuses[key] = true;
    }
  }

  return res.status(200).json(successResponse({ statuses }));
}
