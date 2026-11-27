import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { profileSocialLinkWriteSchema } from "@/schemas/admin-ops/profiles";

/**
 * EDITING A BENEFICIARY ORGANIZATION, the way a profile is edited.
 *
 * This route moved here from `organizations/[id].ts` (same URL — Next.js will not accept both a
 * `[id].ts` and an `[id]/index.ts`) when the row gained the sibling `[id]/image.ts` and grew from
 * three flags into an editor.
 *
 * WHAT IT REFUSES IS THE POINT.
 *
 * `name` and `ein` are the LEGAL IDENTITY and are not in the schema at all. `name` is UNIQUE, it
 * is what the every.org import dedupes on, and it is the string that `podcast_pledges`'
 * consent snapshot froze at the moment a backer agreed — so a rename here would silently
 * disagree with what someone consented to. `ein` is the number a remittance is reconciled
 * against. An admin who needs a different name on the page sets `display_name`, which is
 * presentation only: fan-facing surfaces render `display_name || name`, and the consent
 * snapshots that already named the old string stay exactly as they were written.
 *
 * `image_url` is not here either. `[id]/image.ts` owns it, because a logo is bytes-and-storage
 * with its own magic-byte check and its own bucket, and a passthrough field here would be a
 * second, unvalidated way to set the same column.
 *
 * `.strict()`, so a key this route does not know about is a 400 rather than a silent no-op. The
 * previous non-strict schema meant a client typo (`display_desc`) saved nothing and reported
 * success — on an editor where saving is the entire interaction.
 *
 * SOCIAL LINKS ARE http(s)-ONLY, reusing `profileSocialLinkWriteSchema` — the same shape and the
 * same scheme guard the profiles/speaker path uses, because these render as `<a href>` on the
 * fan-facing beneficiary card and zod's bare `.url()` happily accepts `javascript:` and `data:`.
 */

/** [{name, url}], profiles' shape, with a trimmed and length-capped label. */
const organizationSocialLinkSchema = profileSocialLinkWriteSchema.extend({
  name: z.string().trim().min(1, "Each link needs a label").max(60),
});

const UpdateOrganizationSchema = z
  .object({
    /** The retitling. Empty string clears it, and the row falls back to the legal `name`. */
    display_name: z.string().trim().max(200).nullable().optional(),
    /** The short mission line — the existing column the card shows under the name. */
    display_description: z.string().max(1000).optional(),
    long_description: z.string().max(8000).nullable().optional(),
    website_url: z
      .string()
      .trim()
      .url("website_url must be an absolute http(s) URL")
      .max(500)
      .refine((value) => /^https?:\/\//i.test(value), {
        message: "website_url must start with http:// or https://",
      })
      .optional(),
    social_links: z.array(organizationSocialLinkSchema).max(12).optional(),
    /** Pre-existing directory controls the pane has always had. */
    cause_category: z.string().nullable().optional(),
    is_active: z.boolean().optional(),
    is_501c3_verified: z.boolean().optional(),
  })
  .strict();

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["PATCH"] });
  if (!gate) return;

  const organizationId = req.query.id as string;
  if (!organizationId) {
    return res
      .status(400)
      .json(errorResponse("organization_id_required", "We could not tell which organization this is for."));
  }

  const validation = UpdateOrganizationSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json(errorResponse(validation.error.issues.map((issue) => issue.message).join(", ")));
  }

  // An empty `display_name` is a request to STOP overriding, not to show a blank name, so it is
  // stored as NULL and `display_name || name` resolves back to the legal name on its own.
  const updates: Record<string, unknown> = { ...validation.data };
  if (typeof updates.display_name === "string" && updates.display_name.length === 0) {
    updates.display_name = null;
  }
  if (typeof updates.long_description === "string" && updates.long_description.trim().length === 0) {
    updates.long_description = null;
  }

  if (Object.keys(updates).length === 0) {
    return res
      .status(400)
      .json(errorResponse("organization_update_empty", "There was nothing to change."));
  }

  try {
    const { data, error } = await gate.serviceClient
      .from("verified_organizations")
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq("id", organizationId)
      .select("*")
      .single();

    if (error) {
      throw error;
    }

    if (!data) {
      return res
        .status(404)
        .json(errorResponse("organization_not_found", "That organization is not in the directory."));
    }

    return res.status(200).json(successResponse(data));
  } catch (error) {
    console.error("Failed to update organization:", error);
    return res
      .status(500)
      .json(errorResponse("organization_update_failed", "We could not save that organization."));
  }
}
