"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import type { PreparedPledgeIntent } from "@/interfaces/pledge";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { AppError, isAppError, reportError } from "@/lib/errors";
import { guard, limit, ok, requireFan, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import {
  affirmPledgeConsent,
  getNominationBeneficiaries,
  getPledgeOutcome,
  isServerRefusal,
  preparePledge,
  sendPledgedSupporterEvent,
  type AffirmedConsent,
  type PledgeOutcomeRead,
} from "@/services/pledges";
import { resolvePair } from "@/services/nominations";
import { getBoostStatus, startBoostCheckout } from "@/services/boosts";
import { PLEDGE_CONTACT_EMAIL } from "@/lib/pledging/copy";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { getBaseUrl } from "@/utils/url-helpers";
import { loadShow, loadSpeaker } from "./data";
import { BENEFICIARY_UNREACHABLE, beneficiaryReadOf, type BeneficiaryRead } from "./beneficiary";

/**
 * THE PLEDGE AND BOOST STEPS' MONEY CALLS (docs/routes/nominate.md), over `services/pledges` and
 * `services/boosts`, on `guard` + `callService`. Money ownership is Supabase-user keyed: a pledge
 * action takes the fan's Supabase access token and verifies it (`requireFan`, guard's `fanToken`
 * step); the identity cookie is never proof here. Prepare and consent ask for the fan only once the
 * service's saving gate is open (the engine's order: the gate before identity), so the token is
 * handed to the service as a resolver. Each keeps its route's rate limit and bucket
 * (`<ip>:/api/v2/podcasts/<show id>/...`): the pair is resolved from its slugs first, then limited.
 * Nothing the browser sends is trusted beyond naming the pair. Captured on the server, in `effects`.
 */

const slug = z.string().min(1).max(200).regex(/^[a-z0-9][a-z0-9-]*$/);
const uuid = z.string().uuid();
const Pair = z.object({ podcast: slug, guest: slug });
const SURFACE = "nominate_page";

const UNRESOLVABLE = "This pairing cannot take pledges right now.";
const UNBOOSTABLE = "This pairing cannot be boosted right now.";
const CHECKOUT_FAILED = "Couldn't start checkout. Please try again.";

type Pair = { show: LiveShow & { id: string }; speaker: LiveSpeaker };

/** The pair from its slugs, or `not_found` worded for the step. */
async function pairOf(podcast: string, guest: string, message: string): Promise<Pair> {
  const [show, speaker] = await Promise.all([loadShow(podcast), loadSpeaker(guest)]);
  if (!show?.id || !speaker?.slug) {
    const error = new AppError("not_found");
    error.userMessage = message;
    throw error;
  }
  return { show: show as Pair["show"], speaker };
}

async function requestMeta() {
  const h = await headers();
  return {
    ipAddress: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent"),
  };
}

/**
 * The fan behind a pledge call, asked by the service once its gate is open: their verified profile
 * id, or null when the token proves nobody (the service answers "Please sign in ...").
 */
const fanOf = (accessToken: unknown) => () =>
  requireFan(accessToken).catch((error: unknown) => {
    if (isAppError(error) && error.code === "sign_in") return null;
    throw error;
  });

/** An unexpected failure or a 5xx refusal (a half-done write): reported here (`callService` reports only what is not an `AppError`). */
function reportInternal(error: AppError, where: string): void {
  if (error.code === "internal" || isServerRefusal(error)) reportError(error, { where });
}

/** This step's own words for the refusals the registry words generically. */
const PREPARE_WORDS: Partial<Record<string, string>> = {
  sign_in: "Please sign in to pledge.",
  invalid_input: "Something about this pledge request was invalid. Refresh the page and try again.",
  internal: "We could not start that pledge. Please try again.",
};
const CONSENT_WORDS: Partial<Record<string, string>> = {
  sign_in: "Please sign in to pledge. Nothing was saved.",
  invalid_input: "Something about that confirmation was invalid. Refresh the page and try again.",
  internal: "We could not record your confirmation. Please try again.",
};

/** The pledge events' shared props (`lib/pledging/commitPledge.ts` `eventProps`). */
function pledgeProps({ show, speaker }: { show: { id: string }; speaker: Pick<LiveSpeaker, "slug" | "handle"> }, amountCents: number, isPublic: boolean) {
  return {
    podcast_id: show.id,
    nominee_slug: speaker.slug,
    ...(speaker.handle ? { x_handle: `@${speaker.handle}` } : {}),
    amount_cents: amountCents,
    is_public: isPublic,
    surface: SURFACE,
  };
}

const PrepareInput = Pair.extend({
  amountCents: z.number().int().positive(),
  organizationId: uuid.nullable(),
  isPublic: z.boolean(),
  attemptKey: uuid,
});

/** PREPARE (the press's first call): the draft and its SetupIntent, keyed on the attempt key. */
export async function preparePledgeAction(accessToken: unknown, raw: unknown): Promise<Envelope<PreparedPledgeIntent>> {
  try {
    const { input, ip } = await guard(raw, {
      schema: PrepareInput,
      messages: { invalid_input: "Something about this pledge request was invalid. Refresh the page and try again." },
    });
    const pair = await pairOf(input.podcast, input.guest, UNRESOLVABLE);
    await limit(ip, { key: `/api/v2/podcasts/${pair.show.id}/pledge`, max: 10 });
    const props = pledgeProps(pair, input.amountCents, input.isPublic);
    const reply = await callService(
      preparePledge,
      {
        podcastId: pair.show.id,
        backer: fanOf(accessToken),
        body: {
          total_amount_cents: input.amountCents,
          split_now_percent: 0,
          split_later_percent: 100,
          nominee_slug: pair.speaker.slug,
          ...(input.organizationId ? { beneficiary_organization_id: input.organizationId } : {}),
          is_public: input.isPublic,
          attempt_key: input.attemptKey,
        },
        ...(await requestMeta()),
      },
      async (r) => {
        if (r.ok) {
          await captureServerEvent(ANALYTICS_EVENTS.pledge.prepared, props);
          return {};
        }
        reportInternal(r.error, "preparePledgeAction");
        await captureServerEvent(ANALYTICS_EVENTS.pledge.refused, { ...props, reason: "prepare", error_code: r.error.code });
        return { message: PREPARE_WORDS[r.error.code] };
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const ConsentInput = Pair.extend({
  pledgeId: uuid,
  consentText: z.string().min(1).max(20_000).optional(),
  attribution: z.unknown().optional(),
  amountCents: z.number().int().positive(),
  isPublic: z.boolean(),
});

/** CONSENT (the press's second call): the server's own terms affirmed, the receipt recorded. */
export async function affirmPledgeConsentAction(accessToken: unknown, raw: unknown): Promise<Envelope<AffirmedConsent>> {
  try {
    const { input, ip } = await guard(raw, {
      schema: ConsentInput,
      messages: { invalid_input: "Something about that confirmation was invalid. Refresh the page and try again." },
    });
    const pair = await pairOf(input.podcast, input.guest, UNRESOLVABLE);
    await limit(ip, { key: `/api/v2/pledges/${input.pledgeId}/consent`, max: 60 });
    const reply = await callService(
      affirmPledgeConsent,
      {
        pledgeId: input.pledgeId,
        backer: fanOf(accessToken),
        body: {
          ...(input.consentText ? { consentText: input.consentText } : {}),
          ...(input.attribution !== undefined ? { attribution: input.attribution } : {}),
        },
        ...(await requestMeta()),
      },
      async (r) => {
        if (r.ok) {
          const { pledgedEvent, ...affirmed } = r.data;
          after(() => callService(sendPledgedSupporterEvent, pledgedEvent).catch(() => undefined));
          return {
            data: affirmed,
            message:
              r.data.receipt.status === "failed"
                ? `Your pledge is confirmed. We could not record your receipt just now, so contact ${PLEDGE_CONTACT_EMAIL} if you need a copy.`
                : "Your pledge is confirmed.",
          };
        }
        reportInternal(r.error, "affirmPledgeConsentAction");
        await captureServerEvent(ANALYTICS_EVENTS.pledge.refused, {
          ...pledgeProps(pair, input.amountCents, input.isPublic),
          reason: "consent",
          error_code: r.error.code,
        });
        return { message: CONSENT_WORDS[r.error.code] };
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const OutcomeInput = Pair.extend({ pledgeId: uuid, amountCents: z.number().int().positive(), isPublic: z.boolean() });

/** THE VERDICT, one look per call (the press polls it): confirmed with the contract, failed, or waiting on the webhook. */
export async function pledgeOutcomeAction(accessToken: unknown, raw: unknown): Promise<Envelope<PledgeOutcomeRead>> {
  try {
    const { input, ip } = await guard(raw, { schema: OutcomeInput, messages: { invalid_input: "We could not tell which pledge this is for." } });
    const pair = await pairOf(input.podcast, input.guest, UNRESOLVABLE);
    await limit(ip, { key: `/api/v2/podcasts/${pair.show.id}/pledge-status`, max: 60 });
    const profileId = await requireFan(accessToken).catch((error: unknown) => {
      if (isAppError(error) && error.code === "sign_in") error.userMessage = "Please sign in to see this pledge.";
      throw error;
    });
    const props = pledgeProps(pair, input.amountCents, input.isPublic);
    const reply = await callService(getPledgeOutcome, { pledgeId: input.pledgeId, profileId }, async (r) => {
      if (!r.ok) {
        reportInternal(r.error, "pledgeOutcomeAction");
        return r.error.code === "internal" ? { message: "We could not load this pledge's status just now. Nothing was charged. Please try again." } : {};
      }
      if (r.data.kind === "confirmed") {
        const pledge = r.data.pledge;
        await captureServerEvent(ANALYTICS_EVENTS.pledge.committed, {
          ...props,
          pledge_id: pledge.id,
          fee_cents: pledge.fee_cents,
          earmark_cents: pledge.earmark_cents,
          conditional_status: pledge.conditional_status,
        });
      } else if (r.data.kind === "failed") {
        await captureServerEvent(ANALYTICS_EVENTS.pledge.refused, { ...props, reason: "confirmation", pledge_id: input.pledgeId });
      }
      return {};
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const NoteInput = Pair.extend({
  event: z.enum([ANALYTICS_EVENTS.pledge.refused, ANALYTICS_EVENTS.pledge.pending]),
  amountCents: z.number().int().nonnegative(),
  isPublic: z.boolean(),
  reason: z.enum(["card", "consent", "consent-missing"]).optional(),
  errorCode: z.string().max(80).nullable().optional(),
  pledgeId: uuid.optional(),
  verified: z.boolean().optional(),
});

/**
 * The outcomes only the browser sees (Stripe refused the card, the terms never loaded, the consent
 * call never answered, the webhook is late), captured on the server with the pair it resolves
 * (`services/nominations` `resolvePair`). Analytics only: it writes nothing and answers nothing;
 * a refused request (bad input) or a pair it cannot resolve captures nothing.
 */
export async function notePledgeOutcomeAction(raw: unknown): Promise<void> {
  try {
    const { input } = await guard(raw, { schema: NoteInput });
    const { event, reason, errorCode, pledgeId, verified } = input;
    await callService(resolvePair, { podcastSlug: input.podcast, nominee: input.guest }, async (r) => {
      if (!r.ok || !r.data) return {};
      const { podcastId, nominee } = r.data;
      const speaker = { slug: nominee.slug, handle: nominee.x_handle ? nominee.x_handle.replace(/^@/, "") : null };
      await captureServerEvent(event, {
        ...pledgeProps({ show: { id: podcastId }, speaker }, input.amountCents, input.isPublic),
        ...(reason ? { reason } : {}),
        ...(errorCode ? { error_code: errorCode } : {}),
        ...(pledgeId ? { pledge_id: pledgeId } : {}),
        ...(verified !== undefined ? { verified } : {}),
      });
      return {};
    });
  } catch {
    // Analytics only: a refusal answers nothing (an unexpected failure is reported by `callService`).
  }
}

/**
 * The beneficiary again, after the step's own read failed (the card's "Try again"): the pair from
 * its slugs, the route's limit on its per-show key, then `services/pledges`
 * `getNominationBeneficiaries`. Null for bad input, a pair it cannot resolve, or over the limit; a
 * failed read is `unreachable`, never a claim about the campaign.
 */
export async function loadPledgeBeneficiaryAction(raw: unknown): Promise<BeneficiaryRead | null> {
  try {
    const { input, ip } = await guard(raw, { schema: Pair });
    const [show, speaker] = await Promise.all([loadShow(input.podcast), loadSpeaker(input.guest)]);
    if (!show?.id || !speaker?.slug) return null;
    await limit(ip, { key: `/api/v2/podcasts/${show.id}/beneficiary`, max: 60 });
    const nominee = { podcastId: show.id, nomineeProfileId: speaker.profileId ?? null, nomineeSlug: speaker.slug };
    return await callService(getNominationBeneficiaries, nominee, (r) => (r.ok ? { data: beneficiaryReadOf(r.data) } : {})).then(
      (reply) => reply.data,
      () => BENEFICIARY_UNREACHABLE,
    );
  } catch {
    return null;
  }
}

const BoostInput = Pair.extend({
  amountCents: z.number().int().positive(),
  displayName: z.string().max(200).nullable(),
});

/** What the embedded Checkout needs: the session's secret and the pending boost's id. */
export interface BoostCheckout {
  clientSecret: string;
  boostId: string;
}

/**
 * START A BOOST: the pending row and an embedded Checkout Session. The booster is the identity
 * cookie's viewer: attribution for display only (a boost is paid at Stripe, never proven by it).
 */
export async function startBoostCheckoutAction(raw: unknown): Promise<Envelope<BoostCheckout>> {
  try {
    const { input, ip, viewer } = await guard(raw, { schema: BoostInput, messages: { invalid_input: "That boost couldn't be read. Please try again." } });
    const pair = await pairOf(input.podcast, input.guest, UNBOOSTABLE);
    await limit(ip, { key: `/api/v2/podcasts/${pair.show.id}/boost-checkout`, max: 20 });
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    const proto = h.get("x-forwarded-proto") || (host?.includes("localhost") ? "http" : "https");
    const props = {
      podcast_id: pair.show.id,
      nominee_slug: pair.speaker.slug,
      ...(pair.speaker.handle ? { x_handle: `@${pair.speaker.handle}` } : {}),
      amount_cents: input.amountCents,
      surface: SURFACE,
    };
    const reply = await callService(
      startBoostCheckout,
      {
        podcastId: pair.show.id,
        body: {
          amount_cents: input.amountCents,
          nominee_profile_id: pair.speaker.profileId ?? null,
          // The address the vote was written under, so Stripe prefills it and the boost lands on that profile.
          email: viewer?.email ?? null,
          embedded: true,
          profile_id: viewer?.profile_id ?? null,
          display_name: input.displayName,
        },
        authProfile: async () => viewer?.profile_id ?? null,
        requestBaseUrl: host ? `${proto}://${host}` : getBaseUrl(),
      },
      async (r): Promise<{ data?: BoostCheckout; message?: string }> => {
        if (!r.ok) {
          reportInternal(r.error, "startBoostCheckoutAction");
          return { message: CHECKOUT_FAILED };
        }
        await captureServerEvent(ANALYTICS_EVENTS.boost.checkoutStarted, { ...props, boost_id: r.data.boost_id });
        // Embedded: the service throws when Stripe returns no client secret, so it is always set here.
        return { data: { clientSecret: r.data.client_secret ?? "", boostId: r.data.boost_id }, message: "Checkout is ready." };
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const BoostStatusInput = Pair.extend({ boostId: uuid });

/** HAS THE WEBHOOK RECORDED THIS BOOST AS PAID? One look per call; the flow polls it after Stripe's completion. */
export async function boostStatusAction(raw: unknown): Promise<Envelope<{ status: string; amountCents: number }>> {
  try {
    const { input, ip } = await guard(raw, { schema: BoostStatusInput, messages: { invalid_input: "We could not tell which boost this is for." } });
    const pair = await pairOf(input.podcast, input.guest, UNBOOSTABLE);
    await limit(ip, { key: `/api/v2/podcasts/${pair.show.id}/boost-status`, max: 60 });
    const reply = await callService(
      getBoostStatus,
      { podcastId: pair.show.id, boostId: input.boostId },
      async (r): Promise<{ data?: { status: string; amountCents: number }; message?: string }> => {
        if (!r.ok) {
          reportInternal(r.error, "boostStatusAction");
          return { message: "We could not check this boost just now." };
        }
        if (r.data.status === "paid") {
          await captureServerEvent(ANALYTICS_EVENTS.boost.paid, {
            podcast_id: pair.show.id,
            nominee_slug: pair.speaker.slug,
            ...(pair.speaker.handle ? { x_handle: `@${pair.speaker.handle}` } : {}),
            amount_cents: r.data.amount_cents,
            boost_id: input.boostId,
            surface: SURFACE,
          });
        }
        return { data: { status: r.data.status, amountCents: r.data.amount_cents } };
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
