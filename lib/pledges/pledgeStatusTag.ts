import type { ConditionalPledgeStatus, PledgeStatus } from "@/interfaces/pledge";

/**
 * ONE TAG PER PLEDGE, AND ONE VOCABULARY FOR IT.
 *
 * The dashboard used to render TWO state words on every row: a badge from `getDisplayStatus`
 * ("Active") and a sub-line from `getLaterStatusLabel` ("Awaiting the episode"), plus a third in the
 * detail pane repeating the sub-line inside its own box. Three renderings of one fact, in three
 * vocabularies, on the surface a backer opens to answer exactly one question. "Active" also said
 * nothing a fan could act on: every live pledge is active, and the word describes the row rather than
 * the money.
 *
 * So the state is resolved ONCE, here, from the two-axis pair the database actually stores, and the
 * label set is deliberately small enough to learn at a glance:
 *
 *   Draft             the pledge exists but has not been confirmed
 *   Pledged           card saved, waiting on the episode. The ordinary live state
 *   Episode published the condition was met, so the charge is claimed or in flight
 *   Charged           money moved
 *   Canceled          revoked by the backer, or canceled outright. Nothing was charged
 *   Expired           the window closed without the episode being published
 *   Refunded          charged and returned
 *   Needs action      the charge did not go through and a cure is available
 *
 * "Canceled" COVERS REVOCATION, deliberately: d7 is one term per concept, and a fan who presses
 * "Revoke pledge" and then reads two different words for what happened to it (a "Revoked" badge here,
 * "canceled" in the terms and in the API's own vocabulary) has been given a distinction that does not
 * exist. The revoke CONTROL keeps its verb, because a verb and a state are different parts of speech.
 *
 * TOTAL OVER THE ADMITTED PAIRS (`ADMITTED_PLEDGE_STATE_PAIRS`), and over the legacy shapes the
 * database still holds: a pre-D1 row that captured a send-now portion reads "Charged" even when its
 * conditional half was later canceled, because for that backer money really did move.
 */

export type PledgeTagKey =
  | "draft"
  | "pledged"
  | "episode_confirmed"
  | "charged"
  | "canceled"
  | "expired"
  | "refunded"
  | "needs_action";

/** The whole fan-facing vocabulary. Collected into the copy register by `pledgeSurfaceCopy`. */
export const PLEDGE_STATUS_TAG_LABELS: Record<PledgeTagKey, string> = {
  draft: "Draft",
  pledged: "Pledged",
  episode_confirmed: "Episode published",
  charged: "Charged",
  canceled: "Canceled",
  expired: "Expired",
  refunded: "Refunded",
  needs_action: "Needs action",
};

/**
 * Colour carries the same three-way reading the words do: money moved (emerald), money is committed
 * and live (violet), the pledge is over (slate), something wants the backer (amber/rose). Nothing
 * here is a fourth state; it is the badge agreeing with its own label.
 */
export const PLEDGE_STATUS_TAG_CLASSES: Record<PledgeTagKey, string> = {
  draft: "bg-slate-500/10 text-slate-500 border-slate-500/20",
  pledged: "bg-violet-500/10 text-violet-500 border-violet-500/20",
  episode_confirmed: "bg-violet-500/10 text-violet-600 border-violet-500/30",
  charged: "bg-emerald-500/10 text-emerald-500 border-emerald-500/20",
  canceled: "bg-slate-500/10 text-slate-500 border-slate-500/20",
  expired: "bg-amber-500/10 text-amber-500 border-amber-500/20",
  refunded: "bg-blue-500/10 text-blue-500 border-blue-500/20",
  needs_action: "bg-rose-500/10 text-rose-500 border-rose-500/20",
};

interface TaggablePledge {
  status: PledgeStatus | string;
  conditional_status: ConditionalPledgeStatus | string;
  /**
   * Under conditional-only (D1) this is 0 on every new pledge. A legacy row that carries one really
   * did capture money up front, which is the only reason it is read here.
   */
  send_now_amount_cents: number;
}

/** Whether the row captured money before the episode was confirmed. Legacy shape only. */
function capturedUpFront(pledge: TaggablePledge): boolean {
  return pledge.status === "confirmed" && pledge.send_now_amount_cents > 0;
}

export function resolvePledgeTagKey(pledge: TaggablePledge): PledgeTagKey {
  // A refund is the last thing that happened to the money, whichever axis recorded it.
  if (pledge.status === "refunded" || pledge.conditional_status === "refunded") return "refunded";

  switch (pledge.conditional_status) {
    case "charged":
      return "charged";
    case "failed":
      return "needs_action";
    /*
     * `scheduled_for_charge` and `charging` are two steps of one fan-visible fact: the episode was
     * confirmed and the charge is being made. `charging` is the claim mutex (P4) and lasts seconds;
     * giving it its own word would put a state on screen that is gone before it can be read.
     */
    case "scheduled_for_charge":
    case "charging":
      return "episode_confirmed";
    case "active":
      return "pledged";
    case "expired":
      return "expired";
    case "canceled":
      return capturedUpFront(pledge) ? "charged" : "canceled";
    default:
      break;
  }

  // `conditional_status` "none": a draft, or a legacy 100/0 row with no conditional half at all.
  switch (pledge.status) {
    case "pending":
      return "draft";
    case "failed":
      return "needs_action";
    case "expired":
      return "expired";
    case "canceled":
      return "canceled";
    case "confirmed":
      return capturedUpFront(pledge) ? "charged" : "pledged";
    default:
      /*
       * Not reachable through the mapper, which types both columns. A draft is the safest thing to
       * say about a row nobody recognises: it claims no money moved and no obligation exists.
       */
      return "draft";
  }
}

export interface PledgeStatusTag {
  key: PledgeTagKey;
  label: string;
  className: string;
}

export function resolvePledgeStatusTag(pledge: TaggablePledge): PledgeStatusTag {
  const key = resolvePledgeTagKey(pledge);
  return {
    key,
    label: PLEDGE_STATUS_TAG_LABELS[key],
    className: PLEDGE_STATUS_TAG_CLASSES[key],
  };
}
