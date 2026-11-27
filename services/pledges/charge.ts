import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { appConfigs, podcastPledgeChargeAttempts as attempts, podcastPledgeConsents as consents, podcastPledges as pp } from "@/db/schema";
import type { Db } from "@/db/client";
import { episodeConfirmedSql, isNominationEpisodeConfirmed } from "./predicates";

/**
 * THE ONLY AUTHORIZATION TO MOVE MONEY ON A PLEDGE: `claim_pledge_for_charge`
 * (20260812100403) on Drizzle, step for step. The SQL function stays in the database but is no
 * longer called. Its header comment is the design record; what matters here:
 *
 * - ONE transaction. The pledge row is taken `FOR UPDATE` (no SKIP LOCKED: a contender blocks,
 *   then refuses), the attempt key is reserved and the pair moves to `charging` together, so the
 *   mutex and the idempotency key cannot disagree.
 * - Refusals are VALUES (fifteen codes, evaluated in the SQL's order, pinned by the parity test).
 * - Fail closed: the charging switch must be exactly `true` (spaces trimmed, any case) and
 *   `pledge_charge_settings.maxAttempts` a readable integer of at least 1.
 * - A zero-row transition after the reservation: the only legitimate cause is the episode
 *   confirmation being revoked meanwhile (another table, not locked), which deletes this call's own
 *   reservation and refuses; anything else throws, rolling the reservation back.
 */

export interface ChargeClaimInput {
  pledgeId: string;
  attemptKey: string;
  /** The consent the caller read; a moved pointer refuses `consent_superseded`. */
  consentId: string | null;
  consentTextVersion: string;
}

/** The SQL function's row, camel-cased: `claimed` with the Stripe inputs, or a refusal code. */
export type ChargeClaimRow =
  | {
      claimed: true;
      refusalCode: null;
      attemptNumber: number;
      sendLaterAmountCents: number;
      currency: string;
      stripeCustomerId: string;
      stripePaymentMethodId: string;
    }
  | {
      claimed: false;
      refusalCode: string;
      attemptNumber: null;
      sendLaterAmountCents: null;
      currency: null;
      stripeCustomerId: null;
      stripePaymentMethodId: null;
    };

const refuse = (refusalCode: string): ChargeClaimRow => ({
  claimed: false,
  refusalCode,
  attemptNumber: null,
  sendLaterAmountCents: null,
  currency: null,
  stripeCustomerId: null,
  stripePaymentMethodId: null,
});

/** `lower(btrim(value)) = 'true'`: btrim strips spaces only, so a stray newline is "off", as in SQL. */
export function chargingSwitchOn(value: string | null | undefined): boolean {
  return (value ?? "").replace(/^ +| +$/g, "").toLowerCase() === "true";
}

/**
 * `(settings::jsonb->>'maxAttempts')::int`, null where the SQL would land on its unreadable branch.
 * Integer text only (optional spaces and sign); anything the SQL might read differently (a decimal,
 * an exponent, a JSON number written `3.0`) is null, which refuses: the safe direction. An integer
 * out of int4 range throws, as the cast does.
 */
export function readMaxAttempts(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const value = (parsed as Record<string, unknown>).maxAttempts;
  let text: string;
  if (typeof value === "string") text = value;
  else if (typeof value === "number") {
    // jsonb keeps a number's written scale (`3.0` stays `3.0`), which the cast refuses; JSON.parse
    // forgets it, so read the literal itself (the last occurrence wins, as in jsonb).
    const literals = Array.from(raw.matchAll(/"maxAttempts"\s*:\s*(-?[0-9][0-9.eE+-]*)/g));
    const literal = literals[literals.length - 1]?.[1];
    if (!literal) return null;
    text = literal;
  } else return null;
  if (!/^\s*[+-]?\d+\s*$/.test(text)) return null;
  const n = Number(text.trim());
  if (n > 2147483647 || n < -2147483648) throw new Error(`value "${text.trim()}" is out of range for type integer`);
  return n;
}

export async function claimPledgeForCharge(db: Db, input: ChargeClaimInput): Promise<ChargeClaimRow> {
  if (!input.attemptKey || input.attemptKey.replace(/^ +| +$/g, "") === "") {
    throw new Error("claim_pledge_for_charge requires a non-empty attempt key");
  }

  return db.transaction(async (tx) => {
    // A. The row, locked; a contender blocks here and then reads the row as the winner left it.
    const [pledge] = await tx
      .select({
        podcastId: pp.podcastId,
        nomineeProfileId: pp.nomineeProfileId,
        status: pp.status,
        conditionalStatus: pp.conditionalStatus,
        revocationRequestedAt: pp.revocationRequestedAt,
        reaffirmationRequiredAt: pp.reaffirmationRequiredAt,
        currentConsentId: pp.currentConsentId,
        stripeCustomerId: pp.stripeCustomerId,
        stripePaymentMethodId: pp.stripePaymentMethodId,
        sendLaterAmountCents: pp.sendLaterAmountCents,
        currency: pp.currency,
        attemptCount: pp.conditionalChargeAttemptCount,
        windowClosed: sql<boolean>`(${pp.expiresAt} is null or ${pp.expiresAt} <= now())`,
      })
      .from(pp)
      .where(eq(pp.id, input.pledgeId))
      .for("update");
    if (!pledge) return refuse("pledge_not_found");

    // B. The platform is charging, read fail-closed.
    const configs = await tx
      .select({ key: appConfigs.key, value: appConfigs.value })
      .from(appConfigs)
      .where(inArray(appConfigs.key, ["pledge_charging_enabled", "pledge_charge_settings"]));
    const config = (key: string) => configs.find((c) => c.key === key)?.value ?? null;
    if (!chargingSwitchOn(config("pledge_charging_enabled"))) return refuse("charging_disabled");
    const maxAttempts = readMaxAttempts(config("pledge_charge_settings"));
    if (maxAttempts === null || maxAttempts < 1) {
      console.warn("[pledges] pledge_charge_settings has no readable maxAttempts; refusing to charge");
      return refuse("charging_disabled");
    }

    // C. Anything that would double-charge.
    if (["charged", "charging", "refunded"].includes(pledge.conditionalStatus) || pledge.status === "refunded") {
      return refuse("charge_already_settled");
    }
    const dangling = await tx
      .select({ id: attempts.id })
      .from(attempts)
      .where(
        and(
          eq(attempts.pledgeId, input.pledgeId),
          eq(attempts.purpose, "conditional_charge"),
          eq(attempts.status, "reserved"),
          isNull(attempts.stripeIntentId),
        ),
      )
      .limit(1);
    if (dangling.length > 0) return refuse("charge_outcome_unknown");

    // D. Valid authorization from this person, right now.
    if (pledge.revocationRequestedAt !== null) return refuse("revocation_requested");
    if (pledge.reaffirmationRequiredAt !== null) return refuse("reaffirmation_required");
    if (pledge.currentConsentId === null) return refuse("consent_missing");
    if (pledge.currentConsentId !== (input.consentId ?? null)) return refuse("consent_superseded");

    // Guard 8, compared as TEXT in SQL (`->>` never fails, a missing key is a mismatch).
    const snap = consents.consentRenderSnapshot;
    const [consent] = await tx
      .select({
        version: consents.consentTextVersion,
        termsMismatch: sql<boolean>`(
             (${snap}->>'total_amount_cents') is distinct from ${pp.totalAmountCents}::text
          or (${snap}->>'earmark_cents') is distinct from ${pp.earmarkCents}::text
          or (${snap}->>'fee_cents') is distinct from ${pp.feeCents}::text
          or (${snap}->>'send_later_amount_cents') is distinct from ${pp.sendLaterAmountCents}::text
          or (${snap}->>'beneficiary_assignment_id') is distinct from ${pp.beneficiaryAssignmentId}::text
          or (${snap}->>'recipient_organization_name') is distinct from ${pp.recipientOrganizationNameSnapshot}
          or (${snap}->>'beneficiary_ein') is distinct from ${pp.recipientOrganizationEinSnapshot})`,
      })
      .from(consents)
      .innerJoin(pp, eq(pp.id, input.pledgeId))
      .where(eq(consents.id, pledge.currentConsentId));
    if (!consent) {
      console.warn("[pledges] a pledge points at a consent that does not exist; refusing to charge", { pledgeId: input.pledgeId });
      return refuse("consent_missing");
    }
    if (consent.version !== input.consentTextVersion) return refuse("consent_version_mismatch");
    if (consent.termsMismatch) return refuse("consent_terms_mismatch");

    // E. Ordinary eligibility: the pair, and the columns about to go to Stripe.
    if (
      !(pledge.status === "confirmed" && ["active", "scheduled_for_charge"].includes(pledge.conditionalStatus)) ||
      pledge.stripeCustomerId === null ||
      pledge.stripePaymentMethodId === null ||
      (pledge.sendLaterAmountCents ?? 0) <= 0
    ) {
      return refuse("pledge_state_not_chargeable");
    }
    if (pledge.windowClosed) return refuse("pledge_window_closed");
    const subject = { podcastId: pledge.podcastId, nomineeProfileId: pledge.nomineeProfileId };
    if (!(await isNominationEpisodeConfirmed(tx as unknown as Db, subject))) return refuse("episode_not_confirmed");

    // F. The attempt budget, spent exactly.
    const count = pledge.attemptCount ?? 0;
    if (count >= maxAttempts) return refuse("attempt_budget_exhausted");

    // G. Reserve the key; a conflict means it is already taken (resolved, or another pledge's).
    const reserved = await tx
      .insert(attempts)
      .values({ pledgeId: input.pledgeId, purpose: "conditional_charge", attemptKey: input.attemptKey })
      .onConflictDoNothing({ target: attempts.attemptKey })
      .returning({ id: attempts.id });
    if (reserved.length === 0) return refuse("attempt_key_conflict");

    const next = count + 1;
    const moved = await tx
      .update(pp)
      .set({ conditionalStatus: "charging", conditionalChargeAttemptCount: next, updatedAt: sql`now()` })
      .where(
        and(
          eq(pp.id, input.pledgeId),
          eq(pp.status, "confirmed"),
          inArray(pp.conditionalStatus, ["active", "scheduled_for_charge"]),
          sql`${pp.expiresAt} > now()`,
          isNull(pp.revocationRequestedAt),
          isNull(pp.reaffirmationRequiredAt),
          eq(pp.currentConsentId, pledge.currentConsentId),
          sql`coalesce(${pp.conditionalChargeAttemptCount}, 0) < ${maxAttempts}`,
          episodeConfirmedSql(subject.podcastId, subject.nomineeProfileId),
        ),
      )
      .returning({ id: pp.id });

    if (moved.length === 0) {
      if (!(await isNominationEpisodeConfirmed(tx as unknown as Db, subject))) {
        await tx
          .delete(attempts)
          .where(
            and(
              eq(attempts.attemptKey, input.attemptKey),
              eq(attempts.pledgeId, input.pledgeId),
              eq(attempts.purpose, "conditional_charge"),
              eq(attempts.status, "reserved"),
              isNull(attempts.stripeIntentId),
            ),
          );
        return refuse("episode_not_confirmed");
      }
      throw new Error(
        `claim_pledge_for_charge: pledge ${input.pledgeId} passed every guard and the locked transition matched no row, with its episode still confirmed; refusing to leave a reservation behind`,
      );
    }

    return {
      claimed: true,
      refusalCode: null,
      attemptNumber: next,
      sendLaterAmountCents: pledge.sendLaterAmountCents,
      currency: pledge.currency,
      stripeCustomerId: pledge.stripeCustomerId,
      stripePaymentMethodId: pledge.stripePaymentMethodId,
    };
  });
}
