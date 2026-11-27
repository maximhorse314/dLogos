"use server";

import { z } from "zod";
import type { ApiResponse, Envelope } from "@/types/api";
import type { ErrorCode } from "@/lib/errors";
import { reportError } from "@/lib/errors";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService, type Outcome } from "@/lib/services/callService";
import { adminProfileIdOf, assignBeneficiary, listAdminOrganizations, listBeneficiaryAssignments, removeBeneficiary } from "@/services/pledges/beneficiaryAdmin";
import { enrichVerifiedOrganization } from "@/services/pledges/organizations";
import { isServerRefusal } from "@/services/pledges/refusal";
import { setNominationPledgeOverride } from "@/services/pledges/pledgeSwitches";
import type { NominationPledgeOverride } from "@/lib/pledging/pledgeSwitch";
import type { VerifiedOrganization } from "@/interfaces/pledge";

/**
 * THE ADMIN HUB'S PLEDGING ACTIONS (docs/features/admin-hub/playbook.md): the Causes section (a
 * nomination's or a show's pledge beneficiaries) and a nomination's own pledging switch, over
 * `services/pledges` (`beneficiaryAdmin.ts`, `pledgeSwitches.ts`): one writer for
 * `nomination_beneficiaries`, whose freeze and eligibility answers live there. dLogos admins only
 * (`guard` `auth: "admin"`: the deep access token, never the identity cookie), on the former routes'
 * rate limits.
 */

const BENEFICIARIES = "/api/v2/admin/pledges/beneficiaries";
const MESSAGES: Partial<Record<ErrorCode, string>> = {
  sign_in: "Your session has expired. Sign out and sign in again.",
  forbidden: "This account is not an admin. Sign in with a dLogos address.",
  invalid_input: "That page could not be identified. Reload and try again.",
};
const admin = (token: unknown, key: string) => ({ auth: "admin" as const, token, limit: { key, max: 60 }, messages: MESSAGES });

/** An unexpected failure gets the surface's sentence and is reported (`callService` reports only what is not an `AppError`). */
function failed<T>(where: string, message: string) {
  return (r: Outcome<T>): { message?: string } => {
    if (r.ok) return {};
    if (r.error.code === "internal" || isServerRefusal(r.error)) reportError(r.error, { where });
    return r.error.code === "internal" ? { message } : {};
  };
}

/** The hub's reads take `data` as absent, never null, on a refusal (`components/admin/hub/data/live.ts`). */
const asHubReply = <T,>(envelope: Envelope<T>): ApiResponse<T> => (envelope.success ? { success: true, data: envelope.data, message: envelope.message } : { success: false, message: envelope.message, error: envelope.error });

const PodcastInput = z.object({ podcastId: z.string().uuid() });

/** Every assignment on one podcast: a nomination's own rows and the show's defaults it falls back to, plus the show's switch. */
export async function hubCausesAction(rawToken: unknown, podcastId: unknown): Promise<ApiResponse<Record<string, unknown>>> {
  try {
    const { input } = await guard({ podcastId }, { schema: PodcastInput, ...admin(rawToken, BENEFICIARIES) });
    return asHubReply(ok(await callService(listBeneficiaryAssignments, { podcastId: input.podcastId }, failed("hubCausesAction", "We could not load the beneficiary assignments."))));
  } catch (error) {
    return asHubReply(toEnvelope(error));
  }
}

export async function hubCauseOrganizationsAction(rawToken: unknown): Promise<ApiResponse<VerifiedOrganization[]>> {
  try {
    await guard({}, { schema: z.object({}), ...admin(rawToken, "/api/v2/admin/pledges/organizations") });
    return asHubReply(ok(await callService((db) => listAdminOrganizations(db), undefined, failed("hubCauseOrganizationsAction", "We could not load the organizations just now."))));
  } catch (error) {
    return asHubReply(toEnvelope(error));
  }
}

/** Fill a slot, or change a filled slot's Chosen by (`{ podcast_id, nominee_profile_id | null, organization_id, position, chosen_by }`). */
export async function saveHubCauseAction(rawToken: unknown, body: unknown): Promise<Envelope<{ assignment: unknown; created: boolean }>> {
  try {
    const { admin: actor } = await guard({}, { schema: z.object({}), ...admin(rawToken, BENEFICIARIES) });
    const reply = await callService(
      async (db, input: { body: unknown; userId: string | null }) => assignBeneficiary(db, { body: input.body, adminProfileId: await adminProfileIdOf(db, input.userId) }),
      { body, userId: actor?.userId ?? null },
      async (r) => {
        if (r.ok) {
          // The organization's picture and mission, filled from every.org off the response (never overwriting
          // ours). `next/server` loads here, not at the top: the hub's client bundle imports this module.
          const { organization, ...saved } = r.data;
          const { after } = await import("next/server");
          after(() => callService(enrichVerifiedOrganization, organization).catch(() => undefined));
          return { data: saved, message: r.data.created ? "Beneficiary added." : "Beneficiary updated." };
        }
        if (r.error.code === "invalid_input") return { message: "That beneficiary assignment was not valid. Check the show, the nominee and the organization, then try again." };
        return failed("saveHubCauseAction", "We could not save that beneficiary assignment.")(r);
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Remove one cause (`{ id }`). A cause pledges name is refused (`beneficiary_frozen`, its own sentence). */
export async function removeHubCauseAction(rawToken: unknown, body: unknown): Promise<Envelope<{ removed: string }>> {
  try {
    await guard({}, { schema: z.object({}), ...admin(rawToken, BENEFICIARIES) });
    const reply = await callService(removeBeneficiary, body, (r) => {
      if (r.ok) return { message: "Beneficiary removed." };
      if (r.error.code === "invalid_input") return { message: "Pick the beneficiary to remove, then try again." };
      return failed("removeHubCauseAction", "We could not remove that beneficiary.")(r);
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const SAVED_MESSAGE = {
  on: "Pledging is on for this nomination.",
  off: "Pledging is off for this nomination.",
  show: "This nomination now follows the show's pledging switch.",
} as const;

/** A nomination's own pledging switch: true / false override the show, null follows it. */
export async function saveNominationPledgeOverrideAction(rawToken: unknown, body: unknown): Promise<Envelope<{ pledge_enabled: NominationPledgeOverride }>> {
  try {
    await guard({}, { schema: z.object({}), ...admin(rawToken, "/api/v2/admin/pledges/switches") });
    const reply = await callService(setNominationPledgeOverride, body, (r) => {
      if (r.ok) return { message: r.data.pledge_enabled === null ? SAVED_MESSAGE.show : r.data.pledge_enabled ? SAVED_MESSAGE.on : SAVED_MESSAGE.off };
      if (r.error.code === "invalid_input") return { message: "Pick a nomination and a setting: on, off, or follow the show." };
      return failed("saveNominationPledgeOverrideAction", "That did not save. Try again.")(r);
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
