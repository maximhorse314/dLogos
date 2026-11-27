import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import {
  fetchNonprofitBySlugOrEin,
  mapNonprofitToVerifiedOrgInsert,
} from "@/services/pledges/everyOrg";
import { enrichVerifiedOrganization } from "@/services/pledges/organizations";
import { getDb } from "@/db/client";
import type { VerifiedOrganization } from "@/interfaces/pledge";

/**
 * Admin-only route to import (or re-sync) a verified organization from every.org.
 *
 * Two modes:
 *   1. Import a new org — POST { slug: "nami" } or POST { ein: "431201653" }
 *   2. Re-sync an existing org — POST { id: "<uuid>", slug: "nami" }
 *
 * In mode 2, we preserve the row's UUID (and therefore all linked pledge
 * transactions) while updating name/description/logo/website from every.org.
 * This is how we reseed the original four orgs without breaking existing
 * transaction history.
 */

const ImportSchema = z.object({
  slug: z.string().trim().optional(),
  ein: z.string().trim().optional(),
  id: z.string().uuid().optional(),
  cause_category: z.string().trim().max(100).optional().nullable(),
}).refine((value) => Boolean(value.slug || value.ein), {
  message: "slug or ein is required",
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<VerifiedOrganization | null>>
) {
  const gate = await requirePledgeAdmin(req, res, {
    allowedMethods: ["POST"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!gate) return;

  const validation = ImportSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json(
      errorResponse(validation.error.issues.map((i) => i.message).join(", "))
    );
  }

  const { slug, ein, id, cause_category } = validation.data;

  // Fetch fresh metadata from every.org
  const lookupTerm = slug || ein;
  if (!lookupTerm) {
    return res.status(400).json(errorResponse("slug or ein is required"));
  }

  let nonprofit;
  try {
    nonprofit = await fetchNonprofitBySlugOrEin(lookupTerm);
  } catch (error) {
    console.error("every.org lookup failed:", error);
    return res.status(502).json(
      errorResponse("every_org_lookup_failed", "Couldn't look up that organization on every.org. Please try again.")
    );
  }

  if (!nonprofit) {
    return res.status(404).json(errorResponse(`No nonprofit found on every.org for "${lookupTerm}"`));
  }

  const supabase = gate.serviceClient;
  const payload = {
    ...mapNonprofitToVerifiedOrgInsert(nonprofit),
    cause_category: cause_category ?? undefined,
  };

  try {
    const updateFields = {
      name: payload.name,
      display_description: payload.display_description,
      ein: payload.ein,
      website_url: payload.website_url,
      image_url: payload.image_url,
      every_org_slug: payload.every_org_slug,
      every_org_profile_url: payload.every_org_profile_url,
      is_active: true,
      is_501c3_verified: true,
      ...(cause_category !== undefined ? { cause_category } : {}),
      updated_at: new Date().toISOString(),
    };

    if (id) {
      // Mode 2: explicit row UPDATE (preserves UUID + transaction history)
      const { data, error } = await supabase
        .from("verified_organizations")
        .update(updateFields)
        .eq("id", id)
        .select("*")
        .single();

      if (error) throw error;
      return res
        .status(200)
        .json(successResponse(await enriched(supabase, data as VerifiedOrganization)));
    }

    // Mode 1: manual find-or-create. We can't use ON CONFLICT because the
    // unique indexes on ein and every_org_slug are partial (WHERE col IS NOT
    // NULL), and Postgres won't infer partial indexes from ON CONFLICT without
    // the predicate spelled out — something Supabase .upsert() doesn't expose.
    // Doing the lookup in application code is clearer anyway: prefer an
    // every_org_slug match, fall back to EIN, otherwise insert fresh.
    let existingId: string | null = null;

    if (payload.every_org_slug) {
      const { data: slugMatch, error: slugError } = await supabase
        .from("verified_organizations")
        .select("id")
        .eq("every_org_slug", payload.every_org_slug)
        .maybeSingle();
      if (slugError) throw slugError;
      existingId = slugMatch?.id ?? null;
    }

    if (!existingId && payload.ein) {
      const { data: einMatch, error: einError } = await supabase
        .from("verified_organizations")
        .select("id")
        .eq("ein", payload.ein)
        .maybeSingle();
      if (einError) throw einError;
      existingId = einMatch?.id ?? null;
    }

    if (existingId) {
      const { data, error } = await supabase
        .from("verified_organizations")
        .update(updateFields)
        .eq("id", existingId)
        .select("*")
        .single();

      if (error) throw error;
      return res
        .status(200)
        .json(successResponse(await enriched(supabase, data as VerifiedOrganization)));
    }

    const { data, error } = await supabase
      .from("verified_organizations")
      .insert({
        ...updateFields,
        created_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) throw error;
    return res
      .status(200)
      .json(successResponse(await enriched(supabase, data as VerifiedOrganization)));
  } catch (error) {
    console.error("Failed to import verified organization:", error);
    return res.status(500).json(
      errorResponse("organization_import_failed", "Couldn't import the organization. Please try again.")
    );
  }
}

/**
 * Fill whatever the SEARCH payload left empty from every.org's DETAILS endpoint, and hand back
 * the row as it now stands.
 *
 * Awaited rather than backgrounded, deliberately: this route already blocks on one every.org
 * call, the admin is watching a row they just asked for, and the response IS the row the picker
 * renders — so a backgrounded fill would show the admin the un-enriched version and leave them
 * wondering whether it worked. `enrichVerifiedOrganization` never throws, so an every.org outage
 * costs this route nothing but the round trip: the import stands with the fields it already had.
 */
async function enriched(
  _supabase: unknown,
  organization: VerifiedOrganization
): Promise<VerifiedOrganization> {
  const { outcome, patch } = await enrichVerifiedOrganization(await getDb(), organization);
  return outcome === "filled" ? { ...organization, ...patch } : organization;
}
