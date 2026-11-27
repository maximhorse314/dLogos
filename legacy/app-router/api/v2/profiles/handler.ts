import type { NextApiRequest, NextApiResponse } from "next";
import { after } from "next/server";
import { getBackendSupabaseUser } from "@/services/backendAuthService";
import { linkClaimedXHandle } from "@/services/auth";
import { isAppError } from "@/lib/errors";
import { callService } from "@/lib/services/callService";
import { UpdateXHandleSchema } from "@/schemas/profile";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { confirmEarlierVotes } from "@/app/_shared/auth/confirmEarlierVotes";

/**
 * PUT /api/v2/profiles: a deep-signed-in user links an X handle to a profile, folding in (or into)
 * the account that holds it. Kept on its old contract (statuses and bodies): the request is checked
 * here (security wrapper, the Supabase user, the body, the user is the caller's own); the link and
 * every fold are `services/auth` `linkClaimedXHandle` (the takeover rule `linkX` shares, one
 * transaction per fold); the earlier-votes capture runs after the response.
 *
 * the X handle is already on another profile?
 *   no:  my profile takes it (and the given email)
 *   yes: both have an email                -> 409
 *        mine has none                     -> mine folds into theirs (theirs is answered)
 *        theirs has none, mine has one     -> theirs folds into mine (mine is answered)
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["PUT", "OPTIONS"],
    rateLimit: { maxRequests: 20, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "PUT") return res.status(405).json(errorResponse(`Method ${req.method} Not Allowed`));

  try {
    const user = await getBackendSupabaseUser(req);
    if (!user) return res.status(401).json(errorResponse("Unauthorized: No authenticated user found"));

    const validationResult = UpdateXHandleSchema.safeParse(req.body);
    if (!validationResult.success) {
      return res.status(400).json(errorResponse(`Invalid profile data: ${validationResult.error.message}`));
    }
    const { id, x_handle: rawXHandle, email, supabase_user_id, image_url } = validationResult.data;
    // The schema already gives profiles.x_handle's form (@-prefixed lowercase).
    const xHandle = rawXHandle ?? "";

    if (user.id !== supabase_user_id) return res.status(403).json(errorResponse("You can only update your own profile"));

    const { data } = await callService(linkClaimedXHandle, { profileId: id, xHandle, email, supabaseUserId: supabase_user_id, imageUrl: image_url }, (r) => {
      if (r.ok && r.data.unconfirmedHandle) {
        const handle = r.data.unconfirmedHandle;
        after(() => confirmEarlierVotes(handle));
      }
      return {};
    });
    return res.status(200).json(successResponse(data.profile));
  } catch (error) {
    if (isAppError(error) && error.code === "not_found") return res.status(404).json(errorResponse("Profile not found."));
    if (isAppError(error) && error.code === "x_already_linked") {
      return res.status(409).json(errorResponse("x_handle_linked_to_other_email", "This X account is already linked to a different email address."));
    }
    // callService has reported anything unexpected; an auth failure keeps its old 401.
    const cause = isAppError(error) ? error.cause : error;
    const authFailure = (cause as Error | undefined)?.message?.includes("auth");
    if (authFailure) return res.status(401).json(errorResponse("unauthorized", "Please sign in to continue."));
    return res.status(500).json(errorResponse("internal_error", "Something went wrong. Please try again."));
  }
}
