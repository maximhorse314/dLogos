import type { NextApiRequest, NextApiResponse } from "next";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";

/**
 * The reconcile surface for the three states where the pledging code deliberately
 * REFUSED TO GUESS (R6). Every row here is a decision a human owes, not a job a
 * sweeper will finish overnight.
 *
 * The predicates are SQL (Track A) and stateless by construction: an anomaly is
 * "an event carrying flag X whose pledge is STILL in the state that made it
 * anomalous". `podcast_pledge_events` is append-only, so there is no `actioned_at`
 * to tick and nothing to forget to tick. Fix the underlying pledge and the row
 * leaves the list on its own.
 *
 * AUTHORIZATION USES `requireAdmin`, the @dlogos.xyz gate every admin surface uses.
 * It reached for it directly while its neighbours were still on a `profiles.is_admin`
 * check nothing maintained; R5 retired that helper, so the whole pledge admin surface is
 * now on one gate.
 */

/**
 * `RETURNS TABLE` functions, so they are reached with `.rpc()`, not `.from()`.
 * Each takes a cutoff with a documented SQL default (24h for a reservation, the
 * Stripe idempotency window itself; 15 minutes for a receipt, so the list does
 * not churn with enqueues still in flight). Those defaults are passed by
 * OMISSION on purpose: duplicating them in TypeScript would put the number in
 * two places and lose the reasoning attached to the SQL one.
 *
 * NOTE FOR THE DEMO LEDGER: `mocks/demo/__tests__/scanRpcs.ts` matches only a
 * STRING LITERAL inside `.rpc(...)`, and these names arrive through this map, so
 * they are invisible to the coverage test and its green result says nothing about
 * them. Acceptable here, since the admin dashboard is ledgered out of demo scope
 * by decision, but it does mean adding a predicate gets no build-enforced nudge.
 */
const PREDICATES = {
  staleReservations: "pledge_stale_charge_reservations",
  anomalies: "pledge_unactioned_anomalies",
  missingReceipts: "pledge_missing_receipts",
} as const;

type PredicateKey = keyof typeof PREDICATES;

/**
 * These mirror the `RETURNS TABLE` column lists in
 * `20260812100304_pledge_reconcile_predicates.sql`. They are the SQL's shape, not
 * a guess at it: if that migration's columns change, these are what tsc points at.
 */
export interface StaleReservationRow {
  attempt_id: string;
  pledge_id: string;
  /** `setup` is replay-safe; `conditional_charge` is not. */
  purpose: string;
  attempt_key: string;
  /**
   * Computed by the predicate, and read rather than re-derived from `purpose`.
   * Whether a reservation may ever be touched automatically is a money decision,
   * and it belongs in exactly one place.
   */
  human_only: boolean;
  reserved_at: string;
  age_hours: number;
  backer_id: string | null;
  podcast_id: string | null;
  pledge_status: string;
  pledge_conditional_status: string;
  total_amount_cents: number;
}

export interface AnomalyRow {
  event_id: string;
  pledge_id: string;
  event_type: string;
  flag: string;
  reason: string | null;
  description: string | null;
  observed_status: string | null;
  observed_conditional_status: string | null;
  current_status: string;
  current_conditional_status: string;
  backer_id: string | null;
  podcast_id: string | null;
  occurred_at: string;
}

export interface MissingReceiptRow {
  consent_id: string;
  pledge_id: string;
  backer_id: string | null;
  podcast_id: string | null;
  pledge_status: string;
  pledge_conditional_status: string;
  total_amount_cents: number;
  confirmed_at: string;
  age_minutes: number;
  is_current_consent: boolean;
}

export interface PledgeObservabilityPayload {
  staleReservations: StaleReservationRow[];
  anomalies: AnomalyRow[];
  missingReceipts: MissingReceiptRow[];
  /**
   * THE LOAD-BEARING FIELD. An observability page whose query is broken renders
   * an empty list, and an empty list on this page means "nothing needs a human".
   * Those two must never look the same, so a predicate that could not be read is
   * named here and the surface says so instead of reporting all-clear.
   */
  unavailable: PredicateKey[];
}

async function readPredicate<T>(
  client: SupabaseClient,
  key: PredicateKey
): Promise<{ rows: T[]; ok: boolean }> {
  const { data, error } = await client.rpc(PREDICATES[key]);
  if (error) {
    console.error(`[pledge observability] ${PREDICATES[key]} read failed`, error);
    return { rows: [], ok: false };
  }
  return { rows: (data ?? []) as unknown as T[], ok: true };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PledgeObservabilityPayload | null>>
) {
  const gate = await requireAdmin(req, res as NextApiResponse<ApiResponse>, {
    allowedMethods: ["GET"],
  });
  if (!gate) return;

  try {
    // Read independently: one missing predicate must not blank the other two,
    // which is the difference between a degraded page and no page.
    const [stale, anomalies, missing] = await Promise.all([
      readPredicate<StaleReservationRow>(gate.serviceClient, "staleReservations"),
      readPredicate<AnomalyRow>(gate.serviceClient, "anomalies"),
      readPredicate<MissingReceiptRow>(gate.serviceClient, "missingReceipts"),
    ]);

    const unavailable: PredicateKey[] = [];
    if (!stale.ok) unavailable.push("staleReservations");
    if (!anomalies.ok) unavailable.push("anomalies");
    if (!missing.ok) unavailable.push("missingReceipts");

    return res.status(200).json(
      successResponse({
        staleReservations: stale.rows,
        anomalies: anomalies.rows,
        missingReceipts: missing.rows,
        unavailable,
      })
    );
  } catch (error) {
    console.error("[pledge observability] read failed", error);
    return res
      .status(500)
      .json(
        errorResponse(
          "observability_read_failed",
          "We could not load the pledging reconcile lists."
        )
      );
  }
}
