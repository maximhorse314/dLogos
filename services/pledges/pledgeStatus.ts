import type Stripe from "stripe";
import type { Db } from "@/db/client";
import type { PledgeContract, PledgeStatusResponse } from "@/interfaces/pledge";
import { getStripe } from "@/lib/pledging/stripe";
import { listPledgeTransactions, readBackerPledgeDetail } from "./contract";
import { reconcilePendingPledge } from "./reconcile";
import { pledgeRefusal } from "./refusal";

export interface PledgeStatusInput {
  pledgeId: string;
  /** The verified backer (`guard` `fanToken`). */
  profileId: string;
}

/**
 * WHERE A BACKER'S PLEDGE STANDS, reconciled with Stripe first (`reconcilePendingPledge`, scoped to
 * the backer's own pledge). The core takes the Stripe client; the service passes the app's.
 */
export async function pledgeStatusWith(db: Db, stripe: Stripe, { pledgeId, profileId }: PledgeStatusInput): Promise<PledgeStatusResponse> {
  const reconciled = await reconcilePendingPledge(db, stripe, { pledgeId, backerProfileId: profileId });
  if (!reconciled) throw pledgeRefusal("pledge_not_found");
  const transactions = await listPledgeTransactions(db, pledgeId);
  return {
    status: reconciled.status,
    conditional_status: reconciled.conditional_status ?? "none",
    latest_transaction_status: transactions[0]?.status,
    retry_required: reconciled.conditional_status === "failed",
  };
}

export async function getPledgeStatus(db: Db, input: PledgeStatusInput): Promise<PledgeStatusResponse> {
  return pledgeStatusWith(db, getStripe(), input);
}

/** One look at a just-made pledge: confirmed (with its contract), failed, or not settled yet. */
export type PledgeOutcomeRead = { kind: "confirmed"; pledge: PledgeContract } | { kind: "failed" } | { kind: "waiting" };

const confirmedContract = async (db: Db, input: PledgeStatusInput): Promise<PledgeOutcomeRead> => ({
  kind: "confirmed",
  pledge: (await readBackerPledgeDetail(db, input.profileId, input.pledgeId)).pledge,
});

/**
 * THE PRESS'S VERDICT, one look per call (the nominate flow polls it): a failure on either axis
 * first, then not-yet-confirmed as `waiting` (the webhook confirms a pledge, so waiting is not a
 * failure), then the backer's own contract.
 */
export async function pledgeOutcomeWith(db: Db, stripe: Stripe, input: PledgeStatusInput): Promise<PledgeOutcomeRead> {
  const { status: state, conditional_status } = await pledgeStatusWith(db, stripe, input);
  if (state === "failed" || conditional_status === "failed") return { kind: "failed" };
  if (state !== "confirmed") return { kind: "waiting" };
  return confirmedContract(db, input);
}

export async function getPledgeOutcome(db: Db, input: PledgeStatusInput): Promise<PledgeOutcomeRead> {
  return pledgeOutcomeWith(db, getStripe(), input);
}

/**
 * AFTER A RETRY PAYMENT (`/pledges/[id]/complete` polls it): `confirmed` first, so a confirmed pledge
 * whose later charge is still marked failed answers `confirmed`; otherwise failed or waiting.
 */
export async function pledgeConfirmationWith(db: Db, stripe: Stripe, input: PledgeStatusInput): Promise<PledgeOutcomeRead> {
  const status = await pledgeStatusWith(db, stripe, input);
  if (status.status === "confirmed") return confirmedContract(db, input);
  return { kind: status.status === "failed" || status.conditional_status === "failed" ? "failed" : "waiting" };
}

export async function getPledgeConfirmation(db: Db, input: PledgeStatusInput): Promise<PledgeOutcomeRead> {
  return pledgeConfirmationWith(db, getStripe(), input);
}
