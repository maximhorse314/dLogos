import {
  createBackendSupabaseClient,
  createBackendServiceRoleClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import { z } from "zod";
import type { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi, withApiSecurity } from "@/utils/apiSecurity";
import { isDLogosEmail, formatTwitterHandle } from "@/utils/utils";
import {
  resolveNomineeIdentifier,
  createNominationSignature,
} from "@/services/nomineeProfileService";
import { findSignerSignature } from "@/lib/nomination/hasSignedNomination";
import { readNominationShareAlias } from "@/lib/urlAliases/readShareAlias";
import { scheduleVoteSideEffects } from "@/lib/nomination/voteSideEffects";
import { listNominationSignatures } from "@/services/nominationSignatureListService";
import { sendServiceResult } from "@/lib/api/serviceResult";

async function checkIsAdmin(req: NextApiRequest): Promise<boolean> {
  const supabaseUser = await getBackendSupabaseUser(req);
  return Boolean(supabaseUser?.email && isDLogosEmail(supabaseUser.email));
}

// ============================================================================
// Nomination Signatures API
// GET: List signatures for a nomination (paginated, filterable)
// POST: Create a new signature (petition sign)
// DELETE: Remove a signature (admin only — callers pass ?signatureId=<uuid>)
// ============================================================================

// DELETE accepts the signatureId via the query string since this is a
// collection endpoint (no dedicated /[signatureId]/index.ts route).
const DeleteSignatureQuerySchema = z.object({
  signatureId: z.string().uuid("Invalid signature ID"),
});

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
});

const PaginationSchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  public_only: z
    .string()
    .optional()
    .transform((val) => val === "true"),
  with_comment: z
    .string()
    .optional()
    .transform((val) => val === "true"),
  featured_only: z
    .string()
    .optional()
    .transform((val) => val === "true"),
  with_video: z
    .string()
    .optional()
    .transform((val) => val === "true"),
  email: z
    .string()
    .email()
    .optional(),
});

const CreateSignatureSchema = z.object({
  first_name: z.string().min(1, "First name is required").max(100),
  last_name: z.string().max(100).default(""),
  email: z.string().email("Invalid email address").max(255),
  display_name: z.string().max(200).optional(),
  is_public: z.boolean().default(true),
  // The pledge takeover has one public-name choice for both records. Updating an
  // existing vote is allowed only after the request proves ownership below.
  sync_existing_listing: z.boolean().optional().default(false),
  comment: z.string().max(1000).optional(),
  referrer_code: z.string().max(10).optional(),
  // Metadata fields (for vote migration support)
  field: z.string().max(50).optional(),
  has_warm_connection: z.boolean().optional(),
  warm_connection_details: z.string().max(1000).optional(),
  source: z.enum(["app", "x", "google"]).optional().default("app"),
  content_url: z.string().url().optional(),
  image_url: z.string().url().optional(),
});

// Response types
interface CreateSignatureResponse {
  id: string;
  podcast_id: string;
  x_handle: string;
  display_name: string;
  is_public: boolean;
  invite_code: string;
  signature_number: number;
  first_name: string;
  created_at: string;
  already_signed?: boolean;
  /** The nomination's share link alias (`/d/<alias>`), for the share step right after the vote. */
  share_alias?: string | null;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Apply different security based on method
  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  } else if (method === "DELETE") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["DELETE", "OPTIONS"],
      requireAuth: true,
      rateLimit: { maxRequests: 60, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  } else {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 30, windowMs: 60000 },
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;
  }

  const supabase = createBackendSupabaseClient(req);

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { id: podcastId, xHandle } = queryResult.data;
  // normalizedHandle (@-prefixed) is used only where the column value is
  // specifically a handle (e.g. the x_handle eq-check in the POST idempotency
  // probe and the already-signed response body). For resolveNomineeIdentifier
  // we pass the RAW route param so slug segments are resolved by the slug
  // lookup path (slugs never start with '@'; adding '@' would cause a miss).
  const normalizedHandle = formatTwitterHandle(xHandle)!;

  if (method === "GET") {
    try {
      const paginationResult = PaginationSchema.safeParse(req.query);
      if (!paginationResult.success) {
        return res
          .status(400)
          .json(
            errorResponse(
              `Invalid pagination parameters: ${paginationResult.error.message}`
            )
          );
      }

      const { page, limit, public_only, with_comment, featured_only, with_video, email } =
        paginationResult.data;

      // The RAW xHandle param (not normalizedHandle): slug segments resolve by slug.
      const result = await listNominationSignatures(supabase, {
        podcastId,
        nomineeKey: xHandle,
        page,
        limit,
        publicOnly: public_only,
        withComment: with_comment,
        featuredOnly: featured_only,
        withVideo: with_video,
        email,
      });
      // Prevent caching so mutations always get fresh data
      if (result.body.success) res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      return sendServiceResult(res, result);
    } catch (error) {
      console.error("Signatures GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  if (method === "POST") {
    try {
      const bodyResult = CreateSignatureSchema.safeParse(req.body);
      if (!bodyResult.success) {
        return res
          .status(400)
          .json(errorResponse(`Invalid request body: ${bodyResult.error.message}`));
      }

      const {
        first_name,
        last_name,
        email,
        display_name,
        is_public,
        sync_existing_listing,
        comment,
        referrer_code,
        // Metadata fields
        field,
        has_warm_connection,
        warm_connection_details,
        source,
        content_url,
        image_url,
      } = bodyResult.data;

      // Generate display name if not provided
      const finalDisplayName =
        display_name ||
        (is_public ? `${first_name} ${last_name.charAt(0)}.` : "Anonymous");

      // Resolve nominee profile for the POST path (slug or handle param).
      // This is done here rather than at the top of the handler so the GET
      // and DELETE paths retain their own resolution calls (each independently
      // needed). Pass the RAW xHandle param so slug segments work.
      const nomineeProfileForPost = await resolveNomineeIdentifier(xHandle);
      if (!nomineeProfileForPost) {
        return res.status(404).json(errorResponse("Nominee not found"));
      }

      // A listing sync changes an existing public record, so authenticate before the
      // idempotency probe and key that probe on the verified profile as well as email.
      // The ordinary public vote path keeps its email-only behavior.
      let verifiedListingProfileId: string | null = null;
      if (sync_existing_listing) {
        const verifiedUser = await getBackendSupabaseUser(req);
        if (!verifiedUser?.id || !verifiedUser.email) {
          return res
            .status(401)
            .json(errorResponse("Verify your email before changing this vote's public listing."));
        }
        if (verifiedUser.email.toLowerCase() !== email.toLowerCase()) {
          return res.status(403).json(errorResponse("This vote belongs to another profile."));
        }

        const { data: verifiedProfile } = await supabase
          .from("profiles")
          .select("id")
          .eq("supabase_user_id", verifiedUser.id)
          .single();
        if (!verifiedProfile?.id) {
          return res.status(403).json(errorResponse("This vote belongs to another profile."));
        }
        verifiedListingProfileId = verifiedProfile.id;
      }

      // Try to find profile ID by email to link the signature to the user's profile.
      // A verified pledge path already has the stronger profile-keyed answer.
      let signerId: string | null = null;
      if (verifiedListingProfileId) {
        signerId = verifiedListingProfileId;
      } else {
        const { data: profile } = await supabase
          .from("profiles")
          .select("id")
          .eq("email", email.toLowerCase())
          .single();
        if (profile) signerId = profile.id;
      }

      // Check if email already signed this nomination.
      // Filter by nominee_profile_id (FK) — works for both handle-based and
      // X-less nominees, and is correct for slug-based URL params.
      //
      // Routed through the shared signer-identity helper (S10) so the probe and
      // P5-R2's vote gate cannot drift apart on what identifies a signer. The
      // identity stays `{ email }` alone, which is byte-identical SQL: this is
      // the anonymous/shallow write path, where the signer often has no profile
      // yet, and `signerId` below is derived FROM this email rather than known
      // before it.
      //
      // The read failure is swallowed exactly as it was before (`.single()`'s
      // error was destructured away), because changing how the vote write path
      // reacts to a broken read is a decision of its own, not a refactor's to
      // make. It is at least logged now rather than silent.
      let existingSignature: {
        id: string;
        invite_code: string | null;
        signature_number: number | null;
        signer_id: string | null;
        display_name: string;
        is_public: boolean;
      } | null = null;
      try {
        existingSignature = await findSignerSignature<{
          id: string;
          invite_code: string | null;
          signature_number: number | null;
          signer_id: string | null;
          display_name: string;
          is_public: boolean;
        }>(
          supabase,
          {
            podcastId,
            nomineeProfileId: nomineeProfileForPost.id,
            identity: sync_existing_listing
              ? { profileId: verifiedListingProfileId, email }
              : { email },
          },
          "id, invite_code, signature_number, signer_id, display_name, is_public"
        );
      } catch (probeError) {
        console.warn("Signature idempotency probe failed; treating as no existing signature:", probeError);
      }

      if (existingSignature) {
        if (sync_existing_listing) {
          if (
            !signerId ||
            !verifiedListingProfileId ||
            (existingSignature.signer_id !== null &&
              existingSignature.signer_id !== verifiedListingProfileId)
          ) {
            return res.status(403).json(errorResponse("This vote belongs to another profile."));
          }

          const { error: listingError } = await supabase
            .from("nomination_signatures")
            .update({ signer_id: signerId, display_name: finalDisplayName, is_public })
            .eq("id", existingSignature.id);

          if (listingError) {
            console.error("Signature listing sync failed:", listingError);
            return res.status(500).json(errorResponse("Could not update the vote listing."));
          }
        } else if (signerId && !existingSignature.signer_id) {
          // Keep the legacy idempotent link behavior for ordinary vote callers.
          await supabase
            .from("nomination_signatures")
            .update({ signer_id: signerId })
            .eq("id", existingSignature.id)
            .is("signer_id", null);
        }

        // Return existing signature info (idempotent)
        return res.status(200).json(
          successResponse({
            id: existingSignature.id,
            podcast_id: podcastId,
            x_handle: nomineeProfileForPost.x_handle ?? xHandle,
            display_name: sync_existing_listing
              ? finalDisplayName
              : existingSignature.display_name,
            is_public: sync_existing_listing ? is_public : existingSignature.is_public,
            invite_code: existingSignature.invite_code,
            signature_number: existingSignature.signature_number,
            first_name,
            already_signed: true,
            share_alias: await readNominationShareAlias(createBackendServiceRoleClient(), podcastId, nomineeProfileForPost.id),
          } as CreateSignatureResponse)
        );
      }

      // Get IP hash for fraud prevention
      const forwarded = req.headers["x-forwarded-for"];
      const ip = typeof forwarded === "string" ? forwarded.split(",")[0] : req.socket.remoteAddress;
      const ipHash = ip
        ? Buffer.from(ip).toString("base64").slice(0, 64)
        : null;

      // Create new signature via nomineeProfileService (resolves by profileId so
      // both handle-based and X-less nominees work).
      let signature: { id: string; invite_code: string; signature_number: number; is_new: boolean };
      try {
        signature = await createNominationSignature({
          podcastId,
          nominee: { profileId: nomineeProfileForPost.id },
          signer: {
            signerId,
            firstName: first_name,
            lastName: last_name,
            email: email.toLowerCase(),
            displayName: finalDisplayName,
            isPublic: is_public,
            comment: comment || null,
            ipHash,
            referrerCode: referrer_code || null,
          },
        });
      } catch (createErr: any) {
        console.error("Error creating signature:", createErr);

        // Map known Postgres error codes — createNominationSignature preserves
        // the .code property from the underlying Supabase/PostgREST error.
        const pgCode: string | undefined = (createErr as { code?: string }).code;
        const msg: string = createErr?.message ?? "";
        if (pgCode === "23505" || msg.includes("23505") || msg.includes("already signed")) {
          // A concurrent insert can win after the first probe. Refetch through the same
          // verified identity and, for the pledge path, synchronize the listing before
          // reporting idempotent success.
          const racedSignature = await findSignerSignature<{
            id: string;
            invite_code: string | null;
            signature_number: number | null;
            signer_id: string | null;
            display_name: string;
            is_public: boolean;
          }>(
            supabase,
            {
              podcastId,
              nomineeProfileId: nomineeProfileForPost.id,
              identity: sync_existing_listing
                ? { profileId: verifiedListingProfileId, email }
                : { email },
            },
            "id, invite_code, signature_number, signer_id, display_name, is_public"
          ).catch(() => null);

          if (racedSignature) {
            if (sync_existing_listing) {
              if (
                !signerId ||
                !verifiedListingProfileId ||
                (racedSignature.signer_id !== null &&
                  racedSignature.signer_id !== verifiedListingProfileId)
              ) {
                return res.status(403).json(errorResponse("This vote belongs to another profile."));
              }
              const { error: listingError } = await supabase
                .from("nomination_signatures")
                .update({ signer_id: signerId, display_name: finalDisplayName, is_public })
                .eq("id", racedSignature.id);
              if (listingError) {
                return res.status(500).json(errorResponse("Could not update the vote listing."));
              }
            }

            return res.status(200).json(
              successResponse({
                id: racedSignature.id,
                podcast_id: podcastId,
                x_handle: nomineeProfileForPost.x_handle ?? xHandle,
                display_name: sync_existing_listing
                  ? finalDisplayName
                  : racedSignature.display_name,
                is_public: sync_existing_listing ? is_public : racedSignature.is_public,
                invite_code: racedSignature.invite_code,
                signature_number: racedSignature.signature_number,
                first_name,
                already_signed: true,
                share_alias: await readNominationShareAlias(createBackendServiceRoleClient(), podcastId, nomineeProfileForPost.id),
              } as CreateSignatureResponse)
            );
          }
          return res
            .status(409)
            .json(errorResponse("You have already signed this petition"));
        }
        if (pgCode === "23503" || msg.includes("23503") || msg.includes("not found")) {
          return res.status(404).json(errorResponse("Podcast not found"));
        }

        return res
          .status(500)
          .json(errorResponse("signature_create_failed", "Couldn't add your signature. Please try again."));
      }

      // If metadata fields are provided, update the signature with them
      // Use service role client to bypass RLS for this update
      if (field || has_warm_connection !== undefined || warm_connection_details || source || content_url || image_url) {
        const updateData: Record<string, any> = {};
        if (field) updateData.field = field;
        if (has_warm_connection !== undefined) updateData.has_warm_connection = has_warm_connection;
        if (warm_connection_details) updateData.warm_connection_details = warm_connection_details;
        if (source) updateData.source = source;
        if (content_url) updateData.content_url = content_url;
        if (image_url) updateData.image_url = image_url;

        // Use service role client to bypass RLS
        const serviceClient = createBackendServiceRoleClient();
        const { error: updateError } = await serviceClient
          .from("nomination_signatures")
          .update(updateData)
          .eq("id", signature.id);

        if (updateError) {
          console.error("Error updating signature metadata:", updateError);
          // Don't fail the request, just log the error - signature was created successfully
        }
      }

      // The nomination's share link. The alias trigger ran inside the insert
      // statement, so a first vote's link already exists here.
      const shareAlias = await readNominationShareAlias(
        createBackendServiceRoleClient(),
        podcastId,
        nomineeProfileForPost.id,
      );

      res.status(201).json(
        successResponse({
          share_alias: shareAlias,
          signature: {
            id: signature.id,
            podcast_id: podcastId,
            x_handle: nomineeProfileForPost.x_handle ?? xHandle,
            display_name: finalDisplayName,
            is_public,
            invite_code: signature.invite_code,
            signature_number: signature.signature_number,
            signer_id: signerId,
            first_name,
            comment,
            created_at: new Date().toISOString(),
            is_new: signature.is_new,
          },
        })
      );

      // Best-effort, off the response path: the favourite, share cards, taxonomy and Resend
      // (lib/nomination/voteSideEffects.ts, shared with the nominate flow's vote action).
      scheduleVoteSideEffects({
        podcastId,
        nominee: nomineeProfileForPost,
        signatureId: signature.id,
        isNew: signature.is_new,
        signerId,
        email,
        firstName: first_name,
        lastName: last_name,
        displayName: finalDisplayName,
        isPublic: is_public,
        comment: comment ?? null,
      });

      return;
    } catch (error) {
      console.error("Signatures POST error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  if (method === "DELETE") {
    const isAdmin = await checkIsAdmin(req);
    if (!isAdmin) {
      return res
        .status(403)
        .json(errorResponse("Admin access required. Only @dlogos.xyz accounts can delete signatures."));
    }

    const deleteQueryResult = DeleteSignatureQuerySchema.safeParse(req.query);
    if (!deleteQueryResult.success) {
      return res
        .status(400)
        .json(errorResponse(`Invalid parameters: ${deleteQueryResult.error.message}`));
    }

    const { signatureId } = deleteQueryResult.data;

    // Use service role client for admin operations (bypasses RLS and handles
    // cascading deletes for related records like nomination_videos).
    const adminSupabase = createBackendServiceRoleClient();

    try {
      // Resolve the nominee profile first (slug or handle) so we scope the delete by profile FK.
      // Pass the RAW xHandle param so slug segments resolve correctly.
      const nomineeProfileForDelete = await resolveNomineeIdentifier(xHandle);
      if (!nomineeProfileForDelete) {
        return res.status(404).json(errorResponse("Nominee not found"));
      }

      // Verify signature belongs to this nomination before deleting.
      // Scope by nominee_profile_id (FK) rather than x_handle.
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

      // Delete any related videos first so the rows don't dangle if the FK
      // isn't configured to cascade.
      await adminSupabase
        .from("nomination_videos")
        .delete()
        .eq("signature_id", signatureId);

      const { error: deleteError } = await adminSupabase
        .from("nomination_signatures")
        .delete()
        .eq("id", signatureId);

      if (deleteError) {
        console.error("Error deleting signature:", deleteError);
        return res
          .status(500)
          .json(errorResponse("delete_signature_failed", "Couldn't delete signature. Please try again."));
      }

      return res.status(200).json(successResponse({ id: signatureId, deleted: true }));
    } catch (error) {
      console.error("Signature delete error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
