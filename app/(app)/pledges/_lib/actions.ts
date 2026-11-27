"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import type { PreparedPledgeIntent } from "@/interfaces/pledge";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { reportError, type AppError } from "@/lib/errors";
import { CLAIM_REFUSAL_SENTENCES, revocationUnavailableMessage, type PledgeErrorCode } from "@/lib/errors/pledging";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { PLEDGE_CONTACT_EMAIL } from "@/lib/pledging/copy";
import {
  getBackerPledgeDetail,
  getPledgeConfirmation,
  getPledgesDashboard,
  listPledgeCommunications,
  prepareCardUpdate,
  prepareChargeRetry,
  reactivatePledge,
  isServerRefusal,
  reaffirmPledge,
  renewPledge,
  revokePledge,
  type PledgeCommunicationSummary,
  type PledgeDetail,
  type PledgeOutcomeRead,
  type PledgesDashboard,
  type PledgeWriteContext,
  type RevokedPledge,
} from "@/services/pledges";

/**
 * THE PLEDGES DASHBOARD AND THE PER-PLEDGE SCREENS (docs/routes/account-pages.md), over
 * `services/pledges` (services.md §7), every action on `guard` + `callService`. Money ownership is
 * Supabase-user keyed: each takes the fan's Supabase access token and `guard` verifies it
 * (`auth: "fanToken"`); the identity cookie, which the email-only login can mint, is never proof.
 * Each keeps its old route's rate limit (same key, `<ip>:<path>`, 60 a minute). A refusal answers its
 * registry code with the registry's sentence (`lib/errors/pledging.ts`) unless this surface words it
 * its own way; an unexpected failure gets the surface's sentence and is reported.
 */

const MAX = 60;
const SIGN_IN = "Please sign in to manage your pledges.";
const UNKNOWN_PLEDGE = "We could not tell which pledge this is for.";
const pledgeId = z.string().uuid();
const NoInput = z.object({});
const PledgeRef = z.object({ pledgeId });
/** A rate-limit key from an unvalidated path segment (bounded, so a long string cannot bloat the store). */
const seg = (raw: unknown) => String(raw).slice(0, 64);

/**
 * A failure's sentence for this surface: an unexpected one (`internal`) gets `message` and is
 * reported (callService reports only what is not an AppError); a 5xx refusal (a half-done write) is
 * reported too and keeps its registry sentence; any other refusal keeps the registry's.
 */
function internal(error: AppError, where: string, message: string): { message?: string } {
  if (error.code === "internal" || isServerRefusal(error)) reportError(error, { where });
  return error.code === "internal" ? { message } : {};
}

export type PledgesDashboardData = PledgesDashboard;

const DashboardInput = z.object({ selected: pledgeId.nullable() });

/**
 * The backer's pledges, the beneficiaries' directory (their logos), the nominees' slugs and the
 * detail of the pledge the dashboard opens on (`selected`, the `?pledge=` deep link, when it is
 * theirs, else their newest), in one call and one wave. A malformed `selected` is ignored.
 */
export async function loadPledgesDashboard(accessToken: unknown, rawSelected: unknown = null): Promise<Envelope<PledgesDashboardData>> {
  try {
    const selected = DashboardInput.safeParse({ selected: rawSelected ?? null });
    const { fanId } = await guard({}, { schema: NoInput, auth: "fanToken", token: accessToken, limit: { key: "/api/v2/pledges", max: MAX }, messages: { sign_in: SIGN_IN } });
    const input = { profileId: fanId!, selected: selected.success ? selected.data.selected : null };
    const reply = await callService(getPledgesDashboard, input, (r) => (r.ok ? {} : internal(r.error, "loadPledgesDashboard", "We could not load your pledges. Please try again.")));
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** One pledge with its timeline and transactions. */
export async function loadPledgeDetail(accessToken: unknown, rawId: unknown): Promise<Envelope<PledgeDetail>> {
  try {
    const { input, fanId } = await guard(
      { pledgeId: rawId },
      { schema: PledgeRef, auth: "fanToken", token: accessToken, limit: { key: `/api/v2/pledges/${seg(rawId)}`, max: MAX }, messages: { invalid_input: UNKNOWN_PLEDGE, sign_in: SIGN_IN } },
    );
    const reply = await callService(getBackerPledgeDetail, { profileId: fanId!, pledgeId: input.pledgeId }, (r) =>
      r.ok ? {} : internal(r.error, "loadPledgeDetail", "We could not load this pledge. Please try again."),
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const ConfirmationInput = z.object({ podcastId: z.string().uuid(), pledgeId });

/**
 * WHERE A PLEDGE STANDS AFTER ITS RETRY PAYMENT, one look per call (`/pledges/[id]/complete` polls
 * it): the status reconciled with Stripe, and on `confirmed` the contract. Keeps the status route's
 * rate limit and bucket.
 */
export async function loadPledgeConfirmation(accessToken: unknown, rawPodcastId: unknown, rawId: unknown): Promise<Envelope<PledgeOutcomeRead>> {
  try {
    const { input, fanId } = await guard(
      { podcastId: rawPodcastId, pledgeId: rawId },
      {
        schema: ConfirmationInput,
        auth: "fanToken",
        token: accessToken,
        limit: { key: `/api/v2/podcasts/${seg(rawPodcastId)}/pledge-status`, max: MAX },
        messages: { invalid_input: UNKNOWN_PLEDGE, sign_in: "Please sign in to see this pledge." },
      },
    );
    const reply = await callService(getPledgeConfirmation, { profileId: fanId!, pledgeId: input.pledgeId }, (r) =>
      r.ok ? {} : internal(r.error, "loadPledgeConfirmation", "We could not load this pledge's status just now. Nothing was charged. Please try again."),
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** The receipts recorded for one pledge (D10), every state included. */
export async function loadPledgeCommunications(accessToken: unknown, rawId: unknown): Promise<Envelope<{ communications: PledgeCommunicationSummary[] }>> {
  try {
    const { input, fanId } = await guard(
      { pledgeId: rawId },
      {
        schema: PledgeRef,
        auth: "fanToken",
        token: accessToken,
        limit: { key: `/api/v2/pledges/${seg(rawId)}/communications`, max: MAX },
        messages: { invalid_input: UNKNOWN_PLEDGE, sign_in: "Please sign in to see your receipts." },
      },
    );
    const reply = await callService(listPledgeCommunications, { profileId: fanId!, pledgeId: input.pledgeId }, (r) =>
      r.ok ? {} : internal(r.error, "loadPledgeCommunications", "We could not load your receipts. Please try again."),
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/**
 * REVOKE (D6). The answer is the server's canonical row, never a guess: a charge in flight records
 * the request and leaves the pledge live, and the sentence says so.
 */
export async function revokePledgeAction(accessToken: unknown, rawId: unknown): Promise<Envelope<RevokedPledge["pledge"]>> {
  try {
    const { input, fanId } = await guard(
      { pledgeId: rawId },
      {
        schema: PledgeRef,
        auth: "fanToken",
        token: accessToken,
        limit: { key: `/api/v2/pledges/${seg(rawId)}/cancel-later`, max: MAX },
        messages: { invalid_input: UNKNOWN_PLEDGE, sign_in: SIGN_IN },
      },
    );
    const reply = await callService(revokePledge, { profileId: fanId!, pledgeId: input.pledgeId }, (r) => {
      if (!r.ok) {
        if (r.error.code === "revocation_not_available") return { message: revocationUnavailableMessage(r.error.details?.state) };
        return internal(r.error, "revokePledgeAction", "We could not revoke that pledge just now. Nothing was charged. Please try again.");
      }
      const { pledge, outcome, receipt } = r.data;
      after(() =>
        captureServerEvent(ANALYTICS_EVENTS.pledge.revoked, {
          pledge_id: input.pledgeId,
          podcast_id: pledge.podcast_id ?? null,
          outcome: `${pledge.status}/${pledge.conditional_status}`,
          surface: "pledges_dashboard",
        }),
      );
      const message =
        outcome === "revocation_requested"
          ? "We recorded your revocation. A charge on this pledge was already in progress, so we are checking whether it went through and will email you the outcome."
          : receipt.status === "failed"
            ? "Your pledge is revoked. Nothing was charged. We could not record your confirmation email just now."
            : "Your pledge is revoked. Nothing was charged.";
      return { data: pledge, message };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const receiptMissing = (done: string) => `${done} We could not record your receipt just now, so contact ${PLEDGE_CONTACT_EMAIL} if you need a copy.`;

type Affirm = (db: Parameters<typeof renewPledge>[0], ctx: PledgeWriteContext) => Promise<{ expires_at: string | null; receipt: { status: string } }>;

const AFFIRMATIONS: Record<"renew" | "reaffirm" | "reactivate", { run: Affirm; event: string; done: string; failed: string; refused?: Record<string, string> }> = {
  renew: {
    run: renewPledge,
    event: ANALYTICS_EVENTS.pledge.renewed,
    done: "Your pledge window is extended.",
    failed: "We could not extend your pledge. Please try again.",
    refused: { pledge_window_closed: "This pledge's window has already closed, so there is nothing to extend. You can start a new pledge for this nomination." },
  },
  reaffirm: { run: reaffirmPledge, event: ANALYTICS_EVENTS.pledge.reaffirmed, done: "Your pledge terms are confirmed.", failed: "We could not confirm your pledge terms. Please try again." },
  reactivate: { run: reactivatePledge, event: ANALYTICS_EVENTS.pledge.reactivated, done: "Your pledge is open again.", failed: "We could not restart your pledge. Please try again." },
};

export type PledgeAffirmation = keyof typeof AFFIRMATIONS;

const AffirmationInput = z.object({ pledgeId, action: z.enum(["renew", "reaffirm", "reactivate"]) });

/** RENEW, RE-AFFIRM or REACTIVATE (the renewal panel's confirm): the fan's IP and agent on the consent row. */
export async function affirmPledgeAction(accessToken: unknown, rawId: unknown, rawAction: unknown): Promise<Envelope<{ expires_at: string | null }>> {
  try {
    const { input, fanId, ip } = await guard(
      { pledgeId: rawId, action: rawAction },
      {
        schema: AffirmationInput,
        auth: "fanToken",
        token: accessToken,
        limit: { key: `/api/v2/pledges/${seg(rawId)}/${String(rawAction).slice(0, 16)}`, max: MAX },
        messages: { invalid_input: UNKNOWN_PLEDGE, sign_in: SIGN_IN },
      },
    );
    const h = await headers();
    const affirmation = AFFIRMATIONS[input.action];
    const context: PledgeWriteContext = { profileId: fanId!, pledgeId: input.pledgeId, ipAddress: ip || null, userAgent: h.get("user-agent") };
    const reply = await callService(affirmation.run, context, (r) => {
      if (!r.ok) {
        const own = affirmation.refused?.[r.error.code];
        return own ? { message: own } : internal(r.error, "affirmPledgeAction", affirmation.failed);
      }
      after(() => captureServerEvent(affirmation.event, { pledge_id: input.pledgeId, surface: "pledges_dashboard" }));
      return { data: { expires_at: r.data.expires_at }, message: r.data.receipt.status === "failed" ? receiptMissing(affirmation.done) : affirmation.done };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** A recovery refusal's sentence: the claim's own for a claim refusal, else the registry's; an unexpected failure gets `fallback`. */
function recoveryMessage(error: AppError, fallback: string): string | undefined {
  const claim = error.details?.claim ? CLAIM_REFUSAL_SENTENCES[error.code as PledgeErrorCode] : undefined;
  if (claim) return claim;
  return error.code === "internal" ? fallback : undefined;
}

/**
 * RETRY A DECLINED CHARGE (`/pledges/[id]/complete`): the claim, then an on-session PaymentIntent
 * whose secret the screen confirms; the webhook records the outcome, so nothing here says it was
 * charged. Replaces `POST /api/v2/pledges/[id]/retry` (same rate limit and bucket).
 */
export async function retryPledgeChargeAction(accessToken: unknown, rawId: unknown): Promise<Envelope<PreparedPledgeIntent>> {
  try {
    const { input, fanId } = await guard(
      { pledgeId: rawId },
      {
        schema: PledgeRef,
        auth: "fanToken",
        token: accessToken,
        limit: { key: `/api/v2/pledges/${seg(rawId)}/retry`, max: MAX },
        messages: { invalid_input: UNKNOWN_PLEDGE, sign_in: SIGN_IN },
      },
    );
    const reply = await callService(prepareChargeRetry, { profileId: fanId!, pledgeId: input.pledgeId }, (r) => {
      if (!r.ok) {
        // A charge whose outcome nobody knows, or an intent the pledge has no record of, needs a human.
        if (r.error.code === "charge_outcome_unknown" || r.error.code === "internal" || isServerRefusal(r.error)) reportError(r.error, { where: "retryPledgeChargeAction", pledgeId: input.pledgeId });
        after(() => captureServerEvent(ANALYTICS_EVENTS.pledge.refused, { pledge_id: input.pledgeId, reason: "retry", error_code: r.error.code, surface: "pledge_complete" }));
        return { message: recoveryMessage(r.error, "We could not retry that pledge. Please try again.") };
      }
      after(() => captureServerEvent(ANALYTICS_EVENTS.pledge.retryPrepared, { pledge_id: input.pledgeId, surface: "pledge_complete" }));
      return { message: "Confirm the payment to complete your pledge." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/**
 * REPLACE THE CARD (`/pledges/[id]/update-card`): a SetupIntent on the same pledge, terms
 * unchanged, nothing charged. Replaces `POST /api/v2/pledges/[id]/update-card` (same rate limit).
 */
export async function prepareCardUpdateAction(accessToken: unknown, rawId: unknown): Promise<Envelope<PreparedPledgeIntent>> {
  try {
    const { input, fanId } = await guard(
      { pledgeId: rawId },
      {
        schema: PledgeRef,
        auth: "fanToken",
        token: accessToken,
        limit: { key: `/api/v2/pledges/${seg(rawId)}/update-card`, max: MAX },
        messages: { invalid_input: UNKNOWN_PLEDGE, sign_in: SIGN_IN },
      },
    );
    const reply = await callService(prepareCardUpdate, { profileId: fanId!, pledgeId: input.pledgeId }, (r) => {
      if (!r.ok) {
        if (r.error.code === "internal" || isServerRefusal(r.error)) reportError(r.error, { where: "prepareCardUpdateAction", pledgeId: input.pledgeId });
        after(() => captureServerEvent(ANALYTICS_EVENTS.pledge.refused, { pledge_id: input.pledgeId, reason: "card_update", error_code: r.error.code, surface: "pledge_update_card" }));
        return { message: recoveryMessage(r.error, "We could not start that card update. Nothing was charged. Please try again.") };
      }
      after(() => captureServerEvent(ANALYTICS_EVENTS.pledge.cardUpdatePrepared, { pledge_id: input.pledgeId, surface: "pledge_update_card" }));
      return { message: "Add the new card to finish. Your pledge terms do not change and nothing is charged now." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
