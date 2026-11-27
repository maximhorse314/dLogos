import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDb } from "@/db/client";
import {
  getBeneficiaryFreezeOverride,
  getPledgeDefaultOrganizationId,
  PLEDGE_DEFAULT_ORGANIZATION_KEY,
} from "@/services/appConfig";
import { PLEDGE_BENEFICIARY_FREEZE_OVERRIDE_KEY } from "@/constants/appConfigGuardrails";
import {
  getPledgeGating,
  PLEDGE_ENABLED_BY_DEFAULT_KEY,
  PLEDGE_SAVING_ENABLED_KEY,
} from "@/services/appConfig/pledgeGating";

/**
 * GET / PUT /api/v2/admin/pledges/settings
 *
 * THREE `app_configs` rows. Same shape as the polls settings route (requireAdmin,
 * service-role upsert on `key`), because the pattern is already the repo's and a
 * second shape for the same job is a divergence.
 *
 *   `pledge_beneficiary_freeze_override` — the non-production escape hatch from
 *   D9's beneficiary freeze.
 *
 *   `pledge_default_organization_id` — the GLOBAL DEFAULT beneficiary, the last
 *   tier of the resolver chain. It lives here rather than on the beneficiaries
 *   route because it is not an assignment: it names no podcast and no nominee,
 *   and posting it to a route whose schema requires a podcast id would mean
 *   inventing a sentinel for "everywhere".
 *
 *   `pledge_saving_enabled` — may a fan save a pledge at all (2026-10-08). Before
 *   this, turning pledging on in production meant SQL against the live database.
 *
 *   `pledge_enabled_by_default` — does a show with NO pledging switch of its own take
 *   pledges (2026-10-12)? A show switched off stays off; the SQL twin reads the same
 *   row in `nomination_pledge_enabled`.
 *   The CHARGING switch is reported here and never written: moving money is not an
 *   admin toggle.
 *
 * THEY ARE INDEPENDENT IN BOTH DIRECTIONS. A PUT that names only one leaves
 * the other alone, so an operator setting the default cannot silently unlock a
 * freeze, and the production refusal below is scoped to the override alone.
 *
 * PRODUCTION CANNOT TURN IT ON, and the refusal is here as well as in the
 * resolver and the trigger. The resolver already ignores the row in production,
 * so writing it would be harmless — and that is exactly the problem: an admin
 * would see a switch flip, believe the freeze was lifted, and be told nothing
 * when the database refused anyway. A 403 that says why is the honest answer.
 *
 * The reason production is excluded is not caution, it is the earmark: the
 * charity a fan affirmatively directed their money to is not an admin's to
 * change afterwards. Where real money lives the way to change course is P4's
 * admin-close, which revokes every open pledge and mandatorily emails every
 * pledger.
 */

const UpdateSchema = z
  .object({
    beneficiary_freeze_override: z.boolean().optional(),
    /**
     * A verified-organization uuid, or an explicit `null` to CLEAR the global
     * default. `.nullable()` and not merely optional, because "unset it" and
     * "leave it alone" are different instructions and an operator needs both.
     */
    default_organization_id: z.string().uuid().nullable().optional(),
    /** `pledge_saving_enabled`. Allowed in production: that is where it matters. */
    saving_enabled: z.boolean().optional(),
    /** `pledge_enabled_by_default`. Allowed in production, like saving. */
    enabled_by_default: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.beneficiary_freeze_override !== undefined ||
      value.default_organization_id !== undefined ||
      value.saving_enabled !== undefined ||
      value.enabled_by_default !== undefined,
    { message: "Nothing to update" }
  );

/**
 * What the global default currently resolves to, for the admin panes.
 *
 * The organization is read back rather than echoed so the pane can SAY when the
 * configured row points at something that no longer qualifies: the resolver
 * silently ignores an ineligible default (fail-safe), which without this would
 * look from the admin side like pledging switched itself off for every
 * unassigned nomination with no explanation anywhere.
 */
async function readDefaultOrganization(serviceClient: SupabaseClient) {
  const organizationId = await getPledgeDefaultOrganizationId(await getDb());
  if (!organizationId) {
    return { default_organization_id: null, default_organization: null };
  }

  const { data } = await serviceClient
    .from("verified_organizations")
    .select("id, name, ein, is_active, is_501c3_verified")
    .eq("id", organizationId)
    .maybeSingle();

  const organization = data as
    | { id: string; name: string; ein: string | null; is_active: boolean; is_501c3_verified: boolean }
    | null;

  return {
    default_organization_id: organizationId,
    default_organization: organization
      ? {
          id: organization.id,
          name: organization.name,
          ein: organization.ein ?? null,
          eligible: Boolean(organization.is_active && organization.is_501c3_verified),
        }
      : null,
  };
}

/** The saving and charging switches as the write chokepoints read them (fail-closed). */
async function readSwitches(serviceClient: SupabaseClient) {
  const gating = await getPledgeGating(await getDb());
  return {
    pledge_saving_enabled: gating.savingEnabled,
    pledge_charging_enabled: gating.chargingEnabled,
    pledge_enabled_by_default: gating.enabledByDefault,
  };
}

const SAVING_ON_MESSAGE =
  "Pledging is on. Fans can save a pledge on every show whose pledging switch is on. No card is charged while charging is off.";
const SAVING_OFF_MESSAGE =
  "Pledging is paused. New pledges are refused, and pledges already saved are kept.";
const DEFAULT_ON_MESSAGE =
  "Pledging is on by default for every show without a switch of its own. Shows switched off stay off.";
const DEFAULT_OFF_MESSAGE =
  "Pledging is off by default. Only shows switched on take pledges.";

async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["GET", "PUT"] });
  if (!gate) return;

  try {
    const current = await getBeneficiaryFreezeOverride(await getDb());

    if (req.method === "GET") {
      return res.status(200).json(
        successResponse({
          environment: current.environment,
          beneficiary_freeze_override: current.overrideActive,
          beneficiary_freeze_override_available: current.overrideAvailable,
          ...(await readDefaultOrganization(gate.serviceClient)),
          ...(await readSwitches(gate.serviceClient)),
        })
      );
    }

    const parsed = UpdateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res
        .status(400)
        .json(
          errorResponse(
            "invalid_pledge_settings",
            "Those pledge settings aren't valid."
          )
        );
    }

    /**
     * THE GLOBAL DEFAULT, written first and INDEPENDENTLY of the freeze override.
     *
     * The eligibility rule is enforced at SET time as well as at resolve time, for
     * the same reason the beneficiaries route enforces it: an operator who files an
     * unverified organization here and only learns of it when every unassigned
     * nomination silently stops taking pledges has been told nothing useful.
     */
    if (parsed.data.default_organization_id !== undefined) {
      const nextId = parsed.data.default_organization_id;

      if (nextId) {
        const { data: organization, error: organizationError } = await gate.serviceClient
          .from("verified_organizations")
          .select("id")
          .eq("id", nextId)
          .eq("is_active", true)
          .eq("is_501c3_verified", true)
          .maybeSingle();

        if (organizationError) throw new Error(organizationError.message);
        if (!organization) {
          return res.status(400).json(
            errorResponse(
              "organization_unavailable",
              "That organization is not active and 501c3-verified, so it cannot be the global default."
            )
          );
        }
      }

      const { error: defaultError } = await gate.serviceClient.from("app_configs").upsert(
        {
          key: PLEDGE_DEFAULT_ORGANIZATION_KEY,
          // Cleared to an empty string rather than deleted: the resolver rejects any
          // non-uuid value, so "" reads as no default, and keeping the row means the
          // key stays visible to anyone reading app_configs.
          value: nextId ?? "",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" }
      );
      if (defaultError) throw new Error(defaultError.message);
    }

    if (parsed.data.saving_enabled !== undefined) {
      const { error: savingError } = await gate.serviceClient.from("app_configs").upsert(
        {
          key: PLEDGE_SAVING_ENABLED_KEY,
          // Exactly "true" or "false": the reader treats every other value as off.
          value: parsed.data.saving_enabled ? "true" : "false",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" }
      );
      if (savingError) throw new Error(savingError.message);
    }

    if (parsed.data.enabled_by_default !== undefined) {
      const { error: defaultOnError } = await gate.serviceClient.from("app_configs").upsert(
        {
          key: PLEDGE_ENABLED_BY_DEFAULT_KEY,
          // Exactly "true" or "false": the reader treats every other value as off.
          value: parsed.data.enabled_by_default ? "true" : "false",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" }
      );
      if (defaultOnError) throw new Error(defaultOnError.message);
    }

    if (parsed.data.beneficiary_freeze_override === undefined) {
      const settled = await readDefaultOrganization(gate.serviceClient);
      // Re-read, not echoed: the reader decides what the row means.
      const switches = await readSwitches(gate.serviceClient);
      const defaultMessage = settled.default_organization_id
        ? `${settled.default_organization?.name ?? "That organization"} now receives pledges wherever nothing more specific is set.`
        : "The global default recipient is cleared. A nomination with no assignment cannot take pledges.";
      return res.status(200).json(
        successResponse(
          {
            environment: current.environment,
            beneficiary_freeze_override: current.overrideActive,
            beneficiary_freeze_override_available: current.overrideAvailable,
            ...settled,
            ...switches,
          },
          parsed.data.saving_enabled !== undefined
            ? switches.pledge_saving_enabled
              ? SAVING_ON_MESSAGE
              : SAVING_OFF_MESSAGE
            : parsed.data.enabled_by_default !== undefined
              ? switches.pledge_enabled_by_default
                ? DEFAULT_ON_MESSAGE
                : DEFAULT_OFF_MESSAGE
              : defaultMessage
        )
      );
    }

    // Note this refuses in BOTH directions in production, including turning the
    // override off. There is nothing to turn off there — the row is ignored — and
    // a write that appears to succeed would leave a row implying otherwise.
    if (!current.overrideAvailable) {
      return res.status(403).json(
        errorResponse(
          "override_unavailable_in_production",
          "Beneficiary changes on pledged nominations cannot be unlocked in production. The recipient a backer consented to is fixed there; close pledging for the nomination instead."
        )
      );
    }

    const { error } = await gate.serviceClient
      .from("app_configs")
      .upsert(
        {
          key: PLEDGE_BENEFICIARY_FREEZE_OVERRIDE_KEY,
          value: parsed.data.beneficiary_freeze_override ? "true" : "false",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" }
      );
    if (error) throw new Error(error.message);

    // Re-read rather than echoing the request: the resolver, not the caller, decides
    // what the row now means, and it is the resolver's answer the clients obey.
    const updated = await getBeneficiaryFreezeOverride(await getDb());

    return res.status(200).json(
      successResponse(
        {
          environment: updated.environment,
          beneficiary_freeze_override: updated.overrideActive,
          beneficiary_freeze_override_available: updated.overrideAvailable,
          ...(await readDefaultOrganization(gate.serviceClient)),
          ...(await readSwitches(gate.serviceClient)),
        },
        updated.overrideActive
          ? "Beneficiary changes on pledged nominations are unlocked for this test database."
          : "Beneficiary changes on pledged nominations are locked again."
      )
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error("[admin/pledges] settings failed:", detail);
    return res
      .status(500)
      .json(errorResponse("pledge_settings_failed", "We could not save those pledge settings."));
  }
}

export default handler;
