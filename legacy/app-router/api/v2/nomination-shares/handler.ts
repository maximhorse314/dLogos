import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { CreateNominationShareSchema } from "@/schemas/nominationShare";
import { NominationShare } from "@/interfaces/podcast";
import { getAllAuthUserProfileId } from "@/utils/authServer";
import { withApiSecurity } from "@/utils/apiSecurity";
import { submitSupporterEvent, runInBackground } from "@/services/opsRunner";
import { RESEND_EVENTS } from "@/constants/resend";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<{ share: NominationShare | null }>>
) {
  const { method } = req;

  if (method !== "POST") {
    return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
  }

  // Apply security for POST
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 60, windowMs: 60000 }, // 60 per minute
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  try {
    // Attempt to get authenticated user's profile ID — anonymous users are allowed
    let userProfileId: string | null = null;
    try {
      userProfileId = await getAllAuthUserProfileId(req, supabase);
    } catch {
      // No authenticated profile — that's fine; will fall back to sharer_email / anon_id
      userProfileId = null;
    }

    // Validate request body
    const bodyValidation = CreateNominationShareSchema.safeParse(req.body);
    if (!bodyValidation.success) {
      return res.status(400).json(
        errorResponse(
          `Invalid request body: ${bodyValidation.error.issues.map((i) => i.message).join(", ")}`
        )
      );
    }

    const { podcast_id, x_handle, platform, sharer_email, anon_id } = bodyValidation.data;

    // Require at least one identity component
    if (!userProfileId && !sharer_email && !anon_id) {
      return res
        .status(400)
        .json(
          errorResponse(
            "A share must carry an identity: authenticated user, sharer_email, or anon_id"
          )
        );
    }

    // Check if podcast exists
    const { data: podcast, error: podcastError } = await supabase
      .from("podcasts")
      .select("id")
      .eq("id", podcast_id)
      .single();

    if (podcastError || !podcast) {
      return res.status(404).json(errorResponse("Podcast not found"));
    }

    // Build the row — when authenticated, clear anonymous fields to keep identity clean
    const row = {
      podcast_id,
      x_handle,
      sharer_id: userProfileId ?? null,
      sharer_email: userProfileId ? null : (sharer_email ?? null),
      anon_id: userProfileId ? null : (anon_id ?? null),
      platform,
    };

    // Plain insert — do NOT use upsert with onConflict because the dedup index
    // (uq_nomination_shares_identity) is an EXPRESSION index and PostgREST cannot
    // target it by column list.
    const { data: share, error: shareError } = await supabase
      .from("nomination_shares")
      .insert(row)
      .select("id, podcast_id, x_handle, sharer_id, platform, created_at, updated_at")
      .single();

    if (shareError) {
      // Unique-violation → treat as idempotent success (share already recorded)
      if (
        shareError.code === "23505" ||
        shareError.message?.includes("duplicate key")
      ) {
        return res.status(201).json(successResponse({ share: null }));
      }
      console.error("Error recording share:", shareError);
      return res
        .status(500)
        .json(errorResponse("record_share_failed", "Couldn't record share. Please try again."));
    }

    // Best-effort Resend sync — reached only on a genuinely new share row (the dup/error
    // paths returned earlier). Fires only when the sharer's email is resolvable;
    // anon_id-only shares have no contact to create and are skipped.
    const fireResend = async () => {
      let email: string | null = userProfileId ? null : (sharer_email ?? null);
      if (userProfileId) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("email")
          .eq("id", userProfileId)
          .maybeSingle();
        email = (prof as { email?: string | null } | null)?.email ?? null;
      }
      if (!email) return;

      if (!x_handle) return;
      const [guest, podRes] = await Promise.all([
        resolveNomineeIdentifier(x_handle),
        supabase.from("podcasts").select("name, slug").eq("id", podcast_id).maybeSingle(),
      ]);
      const pod = podRes.data as { name?: string; slug?: string } | null;
      if (!guest?.slug || !pod?.slug || !pod?.name) return;

      const guestName =
        [guest.first_name, guest.last_name].filter(Boolean).join(" ").trim() ||
        guest.x_handle ||
        guest.slug;

      await submitSupporterEvent({
        eventKey: RESEND_EVENTS.CAMPAIGN_SHARED,
        sourceId: `shared:${share.id}`,
        payload: {
          email: email.toLowerCase(),
          userId: userProfileId ?? null,
          occurredAt: share.created_at ?? new Date().toISOString(),
          guest: { slug: guest.slug, name: guestName },
          podcast: { slug: pod.slug, name: pod.name },
        },
      });
    };
    runInBackground(fireResend());

    return res.status(201).json(successResponse({ share }));
  } catch (error) {
    console.error("Error in nomination share handler:", error);
    return res
      .status(500)
      .json(errorResponse("internal_error", "Something went wrong. Please try again."));
  }
}
