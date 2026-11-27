import { eq } from "drizzle-orm";
import { podcastPledgeChargeAttempts as attempts } from "@/db/schema";
import type { Db } from "@/db/client";
import { nowIso, pgErrorCode, snakeRow, UNIQUE_VIOLATION } from "./rows";

/**
 * CHARGE-ATTEMPT RESERVATIONS: the row that decides whether a Stripe intent may be created at all.
 * One row per attempt key (`attempt_key` UNIQUE), reserved BEFORE Stripe is called and passed to
 * Stripe as the idempotency key, so a second submit of the same key gets the intent already made.
 * A `conditional_charge` reservation with no intent id means the outcome is UNKNOWN (a timeout or a
 * 5xx after the call): it refuses forever until a human reconciles it against Stripe.
 */

export type ChargeAttemptPurpose = "setup" | "conditional_charge";

/** The outcome of a charge is unknown: the reservation stays `reserved` with no intent, for a human. */
export class ChargeOutcomeUnknownError extends Error {
  readonly attemptKey: string;
  readonly reason: "transport" | "unreconciled_reservation";
  constructor(input: { attemptKey: string; reason: ChargeOutcomeUnknownError["reason"]; cause?: unknown }) {
    super(`Charge outcome unknown for attempt ${input.attemptKey} (${input.reason}). Reconcile against Stripe before retrying.`, { cause: input.cause });
    this.name = "ChargeOutcomeUnknownError";
    this.attemptKey = input.attemptKey;
    this.reason = input.reason;
  }
}

export function isChargeOutcomeUnknownError(error: unknown): error is ChargeOutcomeUnknownError {
  return error instanceof ChargeOutcomeUnknownError;
}

/** Only a definitive card decline proves no money moved; anything else (a timeout, a 5xx) is unknown. */
export function isDefinitiveStripeDecline(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { type?: unknown; code?: unknown; decline_code?: unknown; raw?: { type?: unknown; decline_code?: unknown } };
  if (candidate.type === "StripeCardError" || candidate.raw?.type === "StripeCardError") return true;
  if (typeof candidate.decline_code === "string" && candidate.decline_code.length > 0) return true;
  if (typeof candidate.raw?.decline_code === "string" && candidate.raw.decline_code.length > 0) return true;
  return candidate.code === "card_declined";
}

export interface ChargeAttemptReservation {
  id: string;
  pledge_id: string;
  purpose: ChargeAttemptPurpose;
  attempt_key: string;
  stripe_intent_id: string | null;
  status: "reserved" | "succeeded" | "failed";
  reused: boolean;
}

/**
 * Reserve a key, or read back the reservation it already holds. A key held by another pledge or
 * purpose throws (never reused across pledges); a held `conditional_charge` key with no intent is
 * an unknown outcome and throws `ChargeOutcomeUnknownError`.
 */
export async function reserveChargeAttempt(db: Db, input: { pledgeId: string; purpose: ChargeAttemptPurpose; attemptKey: string }): Promise<ChargeAttemptReservation> {
  try {
    const [row] = await db.insert(attempts).values({ pledgeId: input.pledgeId, purpose: input.purpose, attemptKey: input.attemptKey }).returning();
    return { ...(snakeRow(attempts, row) as unknown as Omit<ChargeAttemptReservation, "reused">), reused: false };
  } catch (error) {
    if (pgErrorCode(error) !== UNIQUE_VIOLATION) throw new Error("Could not reserve a charge attempt", { cause: error });
  }
  const [existing] = await db.select().from(attempts).where(eq(attempts.attemptKey, input.attemptKey)).limit(1);
  if (!existing) throw new Error("An existing charge attempt could not be read back");
  const row = snakeRow(attempts, existing) as unknown as Omit<ChargeAttemptReservation, "reused">;
  if (row.pledge_id !== input.pledgeId || row.purpose !== input.purpose) throw new Error("That attempt key is already in use");
  if (row.purpose === "conditional_charge" && !row.stripe_intent_id) throw new ChargeOutcomeUnknownError({ attemptKey: input.attemptKey, reason: "unreconciled_reservation" });
  return { ...row, reused: true };
}

/** Bind the Stripe intent to its reservation. Logged, never thrown: the intent exists either way. */
export async function recordChargeAttemptIntent(db: Db, attemptKey: string, stripeIntentId: string): Promise<void> {
  try {
    await db.update(attempts).set({ stripeIntentId, updatedAt: nowIso() }).where(eq(attempts.attemptKey, attemptKey));
  } catch (error) {
    console.error("Failed to record charge attempt intent", { attemptKey, stripeIntentId, error });
  }
}

/** Mark a reservation failed after a DEFINITIVE decline only. Logged, never thrown. */
export async function markChargeAttemptFailed(db: Db, attemptKey: string): Promise<void> {
  try {
    await db.update(attempts).set({ status: "failed", updatedAt: nowIso() }).where(eq(attempts.attemptKey, attemptKey));
  } catch (error) {
    console.error("Failed to mark charge attempt failed", { attemptKey, error });
  }
}
