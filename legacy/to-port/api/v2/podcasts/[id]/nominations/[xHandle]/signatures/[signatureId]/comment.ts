import {
  createBackendSupabaseClient,
  createBackendServiceRoleClient,
} from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail, formatTwitterHandle } from "@/utils/utils";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { submitSupporterEvent, runInBackground } from "@/services/opsRunner";
import { RESEND_EVENTS } from "@/constants/resend";

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
  signatureId: z.string().uuid("Invalid signature ID"),
});

const UpdateCommentSchema = z.object({
  comment: z.string().max(1000, "Comment must be 1000 characters or less"),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["PUT", "DELETE", "OPTIONS"],
    rateLimit: { maxRequests: 20, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { id: podcastId, xHandle, signatureId } = queryResult.data;
  // normalizedHandle is kept for any downstream use that specifically needs an
  // @-prefixed handle. For resolveNomineeIdentifier we pass the RAW xHandle so
  // slug-based route segments are resolved via the slug lookup path (adding '@'
  // to a slug would break the first lookup step).
  const normalizedHandle = formatTwitterHandle(xHandle)!;

  if (method === "DELETE") {
    const requesterProfileId = await getAllAuthUserProfileId(req, supabase);

    const { data: requesterProfile, error: requesterProfileError } =
      await supabase
        .from("profiles")
        .select("email")
        .eq("id", requesterProfileId)
        .single();

    if (requesterProfileError) {
      console.error("[podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/comment] fetch requester profile failed", requesterProfileError);
      return res
        .status(500)
        .json(
          errorResponse(
            "fetch_requester_profile_failed",
            "Couldn't fetch requester profile. Please try again."
          )
        );
    }

    if (!requesterProfile?.email || !isDLogosEmail(requesterProfile.email)) {
      return res.status(403).json(errorResponse("Admin access required"));
    }

    const adminSupabase = createBackendServiceRoleClient();

    // Resolve nominee profile (slug or handle) to scope the lookup by FK.
    // Pass the RAW xHandle param so slug segments resolve correctly.
    const nomineeProfileForDelete = await resolveNomineeIdentifier(xHandle);
    if (!nomineeProfileForDelete) {
      return res.status(404).json(errorResponse("Nominee not found"));
    }

    // Verify signature belongs to this nomination before clearing the comment.
    const { data: signature, error: fetchError } = await adminSupabase
      .from("nomination_signatures")
      .select("id, podcast_id, nominee_profile_id")
      .eq("id", signatureId)
      .eq("podcast_id", podcastId)
      .eq("nominee_profile_id", nomineeProfileForDelete.id)
      .single();

    if (fetchError || !signature) {
      return res.status(404).json(errorResponse("Signature not found"));
    }

    const { error: updateError } = await adminSupabase
      .from("nomination_signatures")
      .update({ comment: null })
      .eq("id", signatureId);

    if (updateError) {
      console.error("Error deleting comment:", updateError);
      return res
        .status(500)
        .json(errorResponse("delete_comment_failed", "Couldn't delete comment. Please try again."));
    }

    return res
      .status(200)
      .json(successResponse({ id: signatureId, comment: null }));
  }

  // Verify signature exists for this nomination (for PUT — RLS gatekeeps the
  // non-admin edit flow since commenters can only see/update their own row).
  // Resolve nominee profile (slug or handle) to scope by FK instead of x_handle.
  // Pass the RAW xHandle param so slug segments resolve correctly.
  const nomineeProfileForPut = await resolveNomineeIdentifier(xHandle);
  if (!nomineeProfileForPut) {
    return res.status(404).json(errorResponse("Nominee not found"));
  }

  const { data: signature, error: sigError } = await supabase
    .from("nomination_signatures")
    .select("id, podcast_id, nominee_profile_id, email, signer_id, first_name, last_name, display_name, is_public")
    .eq("id", signatureId)
    .eq("podcast_id", podcastId)
    .eq("nominee_profile_id", nomineeProfileForPut.id)
    .single();

  if (sigError || !signature) {
    return res.status(404).json(errorResponse("Signature not found"));
  }

  if (method === "PUT") {
    try {
      const bodyResult = UpdateCommentSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const { comment } = bodyResult.data;

      // Use service role client to bypass RLS for the update
      const serviceClient = createBackendServiceRoleClient();
      const { data: updateResult, error: updateError } = await serviceClient
        .from("nomination_signatures")
        .update({
          comment: comment.trim() || null,
        })
        .eq("id", signatureId)
        .select("id");

      if (updateError || !updateResult?.length) {
        console.error("Error updating comment:", updateError);
        return res
          .status(500)
          .json(errorResponse("Failed to update comment"));
      }

      const trimmed = comment.trim();
      if (trimmed && signature.email) {
        const guestName =
          [nomineeProfileForPut.first_name, nomineeProfileForPut.last_name]
            .filter(Boolean)
            .join(" ")
            .trim() ||
          nomineeProfileForPut.x_handle ||
          nomineeProfileForPut.slug;
        const occurredAt = new Date().toISOString();

        const fireResend = async () => {
          const svc = createBackendServiceRoleClient();
          const { data: pod } = await svc
            .from("podcasts")
            .select("name, slug")
            .eq("id", podcastId)
            .maybeSingle();
          if (!pod?.slug || !pod?.name) return;

          await submitSupporterEvent({
            eventKey: RESEND_EVENTS.COMMENT_ADDED,
            sourceId: `comment:${signatureId}`,
            payload: {
              email: signature.email.toLowerCase(),
              firstName: signature.first_name ?? undefined,
              lastName: signature.last_name ?? undefined,
              displayName: signature.is_public ? (signature.display_name ?? undefined) : undefined,
              userId: signature.signer_id ?? null,
              occurredAt,
              guest: { slug: nomineeProfileForPut.slug, name: guestName },
              podcast: { slug: pod.slug, name: pod.name },
            },
          });
        };

        runInBackground(fireResend());
      }

      return res.status(200).json(
        successResponse({
          message: "Comment updated successfully",
        })
      );
    } catch (error) {
      console.error("Comment update error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
