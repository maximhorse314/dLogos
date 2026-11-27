import { PLEDGE_CONTACT_EMAIL } from "@/lib/pledging/copy";
import { PLEDGE_OUTCOME_COPY } from "./pledgeOutcome";
import {
  PLEDGE_WINDOW_COPY,
  PLEDGE_WINDOW_UNASSIGNED_SENTENCE,
} from "./pledgeWindow";
import { PLEDGE_STATUS_TAG_LABELS } from "./pledgeStatusTag";
import type { RenewalPanelState } from "./renewalPanelState";

/**
 * EVERY FAN-FACING SENTENCE TRACK C's SURFACES SAY, IN ONE PLACE (F6).
 *
 * `lib/pledging/copy.ts` is the DRY source for pledging's MECHANISM (D5), and its register is policed
 * by `lib/pledging/__tests__/copyRegister.test.ts`. Track C's surfaces also say things — what state a
 * pledge is in, what a fan can do about it, what a card form does — and those sentences began life
 * inline in three components, outside that net. Three reduced nets grew up beside it with different
 * rule sets, which is exactly the "extend the existing net rather than writing a second one"
 * constraint being missed.
 *
 * So the strings live here as DATA, and `collectPledgeSurfaceCopy` hands every one of them to the one
 * net. That is the point of the module: not tidiness, but that a sentence a component cannot export is
 * a sentence no register test can police.
 *
 * WHY NOT IN `copy.ts` ITSELF. That module is the mechanism a legal artifact and six emails restate
 * verbatim, and it is imported by the consent builder. These are surface sentences: a state label, a
 * button's explanation. Mixing them would make the file that composes the hashed preimage depend on
 * the dashboard's wording. Same net, different module.
 */

/** The renewal panel's sentence per state. Nine, counting both `window_closed` branches. */
export const PLEDGE_RENEWAL_PANEL_COPY = {
  canRenew: (untilLabel: string | null) =>
    untilLabel
      ? `This pledge stays open until ${untilLabel}. You can extend it once.`
      : "You can extend this pledge once.",

  /**
   * M11: THE CAUSE IS ONLY NAMED WHEN IT IS KNOWN. This read "Your card details changed" for every
   * reason, and the state is derived from `reaffirmation_required_at` alone, so the first non-card
   * reason would have told a fan a false cause about their own money.
   */
  needsReaffirmation: (reason: string | null) =>
    reason === "card_brand_changed"
      ? "Your card details changed, so we need you to confirm these terms again before this pledge can be charged."
      : "These terms need confirming again before this pledge can be charged.",

  /**
   * IT NEVER SAYS THE CARD FAILED (d7, and the rule `renderPledgeChargeFailed` follows). The decline
   * code belongs to an issuer, we frequently cannot interpret it, and naming the wrong cause sends a
   * fan to argue with the wrong party.
   *
   * The date is the OUTER BOUND on the cure, not the cure deadline: the real window is
   * `min(decline + 7 days, expires_at)` anchored on the ledger, which no contract carries.
   */
  chargeFailed: (closesByLabel: string | null) => {
    const opening = "The charge did not go through, and nothing was charged.";
    const cure = "Putting a new card on file lets us try once more.";
    return closesByLabel
      ? `${opening} ${cure} This pledge closes by ${closesByLabel} at the latest.`
      : `${opening} ${cure}`;
  },

  alreadyRenewed: (untilLabel: string | null) => {
    const limit = "This pledge has already been extended once, which is the limit you agreed to.";
    return untilLabel ? `${limit} It stays open until ${untilLabel}.` : limit;
  },

  episodeConfirmed: () =>
    "The episode for this pledge is published, so the window no longer applies. We will email you a receipt when the charge is made.",

  windowClosedReopenable: (closedOnLabel: string | null) =>
    `${closedSentence(closedOnLabel)} You can reopen it by confirming its terms again.`,

  windowClosedFinal: (closedOnLabel: string | null) =>
    `${closedSentence(closedOnLabel)} It can no longer be reopened, and you can start a new pledge for this nomination.`,

  settledCharged: () => "This pledge is charged, so there is nothing left to extend.",
  settledRefunded: () => "This pledge was refunded.",
  settledRevoked: () => "This pledge is closed and nothing was charged.",

  /**
   * THE REST OF THE TERMS ARE A LINK NOW, AND THE TWO OPERATIVE ONES STAY ON THE PAGE.
   *
   * This panel used to render six clauses inline, which is the whole pledge agreement restated inside
   * a dashboard card, and it buried the two sentences a fan is actually deciding about: what gets
   * charged and by when, and that they can revoke it. The dispute-evidence argument for inline terms
   * is real, and it is satisfied by the two clauses that name the obligation plus a named route to
   * the rest; the hashed preimage the server stores is unchanged either way, because the client has
   * never decided what the terms say.
   */
  termsElsewhere: () => "The rest of the pledge terms are on the terms page, and they have not changed.",
  /** The link's own words. Named for its destination, so it reads as a route rather than as an ask. */
  termsLinkLabel: () => "Read the pledge terms",
} as const;

function closedSentence(closedOnLabel: string | null): string {
  return closedOnLabel
    ? `This pledge closed on ${closedOnLabel} and nothing was charged.`
    : "This pledge is closed and nothing was charged.";
}

/** The panel's one sentence for a state, so the component composes nothing itself. */
export function explainRenewalPanelState(state: RenewalPanelState, expiresAtLabel: string | null): string {
  const c = PLEDGE_RENEWAL_PANEL_COPY;
  switch (state.kind) {
    case "can_renew":
      return c.canRenew(expiresAtLabel);
    case "needs_reaffirmation":
      return c.needsReaffirmation(state.reason);
    case "charge_failed":
      return c.chargeFailed(expiresAtLabel);
    case "already_renewed":
      return c.alreadyRenewed(expiresAtLabel);
    case "episode_confirmed":
      return c.episodeConfirmed();
    case "window_closed":
      return state.canReactivate
        ? c.windowClosedReopenable(expiresAtLabel)
        : c.windowClosedFinal(expiresAtLabel);
    case "settled":
      return state.reason === "charged"
        ? c.settledCharged()
        : state.reason === "refunded"
          ? c.settledRefunded()
          : c.settledRevoked();
    case "not_applicable":
      return "";
  }
}

/** The dashboard's own sentences: the pledge-more offers and the release-status box. */
export const PLEDGE_DASHBOARD_COPY = {
  redraftOffer: () =>
    "This pledge is still a draft, so you can change its amount before confirming.",
  newPledgeOffer: () =>
    "This pledge is closed, so the slot is free for a new one on this nomination.",
  /** Stated ONLY where revoking is available. See `pledgeMoreOffer`. */
  revokeThenNew: () =>
    "To change the amount, revoke this pledge and start a new one. Nothing is charged either way.",

  releasePendingWithDate: (byLabel: string) =>
    `Release status is still pending. If the episode is published before ${byLabel}, dLogos will charge the later amount automatically.`,
  releasePendingNoDate: () =>
    "Release status is still pending. dLogos will charge the later amount automatically once the episode is published.",

  /** The one label a fan sees where a deadline would be, when the row carries none. */
  expiryNotAssigned: () => "Not assigned",

  /**
   * THE FEE HAS ONE NAME EVERYWHERE: "dLogos platform fee". `HOW_PLEDGING_WORKS[3]` already used
   * that phrase while this surface said "dLogos fee", so the disclosure a fan read at pledge time and
   * the line item they read afterwards were two names for one figure (d7: one term per concept).
   */
  feeLabel: () => "dLogos platform fee",
  /** Ankit's wording, verbatim. It answers "what is this for", which is the only question the row raises. */
  feeTooltip: () =>
    "This fee covers payment processing and keeps dLogos running so episodes like this can happen.",

  /**
   * THE REVOKE CONFIRMATION (P5-R11). Revoking was a single click on a control beside "Start a new
   * pledge", with no statement of what it does and no way back. It is a terminal, money-shaped
   * action, so it states its own consequence and asks once.
   */
  revokeConfirmTitle: () => "Revoke this pledge",
  revokeConfirmBody: () =>
    "Revoking cancels this pledge. Your card is never charged, and the pledge stops counting toward this nomination. You can start a new pledge for it afterwards.",

  /** The confirmation dialog's own header. See `PLEDGE_ACTION_LABELS.confirmation` for the split. */
  confirmationTitle: () => "Pledge confirmation",
  confirmationBlurb: () =>
    "What you authorized for this pledge, when you authorized it, and every email we have on record about it.",
  receiptTitle: () => "Pledge receipt",
  receiptBlurb: () =>
    "What was charged for this pledge, and every email we have on record about it.",
} as const;

/** The card-replacement screen and its form. */
export const PLEDGE_CARD_UPDATE_COPY = {
  heading: () => "Put a new card on file",
  blurb: () =>
    "Your pledge keeps the amount, the beneficiary and the closing date you already agreed to. Nothing is charged now.",
  saveButton: () => "Save this card",
  reassurance: () =>
    "Nothing is charged now. Your pledge keeps the amount, the beneficiary and the closing date you already agreed to.",
  saveFailed: () =>
    `We could not save that card. Nothing was charged. Contact ${PLEDGE_CONTACT_EMAIL} if it keeps happening.`,

  saved: () =>
    "Your new card is on file and nothing was charged. Your pledge terms have not changed.",
  /**
   * A card replacement does NOT clear `reaffirmation_required_at` — the webhook is explicit that only
   * the reaffirmation route does — so a fan told they were finished would sit with an unchargeable
   * pledge and no idea why.
   */
  stillNeedsReaffirmation: () =>
    "This pledge still needs you to confirm its terms before it can be charged. You can do that from your pledges page.",

  notReplaceable: () =>
    "This pledge is not in a state where its card can be replaced, and nothing was charged. You can see where it stands on your pledges page, and contact " +
    `${PLEDGE_CONTACT_EMAIL} if that looks wrong.`,
  notFound: () =>
    `We could not find that pledge. If you reached this from an email, contact ${PLEDGE_CONTACT_EMAIL} and we will sort it out.`,
  preparing: () => "Preparing a secure card form.",
} as const;

/**
 * EVERY LABEL ON AN ACTION CONTROL (F6, round 2).
 *
 * The first pass moved the explanatory sentences here and claimed the components owned no fan-facing
 * literals. That was FALSE of the labels: "Start a new pledge", "Change this pledge", the revoke pair,
 * and the renewal panel's three action labels all stayed inline, so the register net could not see them —
 * four rule violations injected into one of them passed 1163 tests.
 *
 * They are the shortest strings on the page and the most read, so they are the last place an unpoliced
 * em dash or exclamation mark should be able to hide. `PLEDGE_ACTION_LABEL_SET` is what lets a test
 * assert that every control a fan can press is named from this table and nowhere else.
 */
export const PLEDGE_ACTION_LABELS = {
  /** The three `can_pledge_more` offers (P5-R3). "Change" for a redraft, never "add". */
  changePledge: "Change this pledge",
  startNewPledge: "Start a new pledge",

  /**
   * D6: under conditional-only the conditional portion IS the whole pledge, so cancelling it revokes
   * the whole thing. A legacy row carrying a captured send-now portion keeps the narrower label.
   */
  revokePledge: "Revoke pledge",
  cancelLaterCharge: "Cancel later charge",

  /** The confirmation dialog's dismiss. Named for what it does, never "Cancel" beside a cancel action. */
  keepPledge: "Keep this pledge",

  /**
   * The card's own way back to the nomination's pledge entry. A LINK, not the takeover: it works
   * whether or not the cutover flag is on, and it lands on the flow itself via `#pledge`.
   */
  pledgeMore: "Pledge more",

  /**
   * D10's artifact, under the name that is true of it. "Receipt" is reserved for a pledge that
   * CHARGED -- a record of money that moved -- so an uncharged pledge offers a CONFIRMATION of what
   * was authorized instead. Calling both a receipt is how a fan comes to believe they have been
   * charged.
   */
  confirmation: "Confirmation",
  receipt: "Receipt",

  /** The renewal panel's three POST actions. */
  renew: "Extend this pledge",
  reaffirm: "Confirm these terms",
  reactivate: "Reopen this pledge",

  /** The two decline cures, which are links rather than posts because each needs its own Stripe mount. */
  updateCard: "Put a new card on file",
  completeCharge: "Complete this charge",
} as const;

/** Every label, for the membership guard. A control named outside this set fails that test. */
export const PLEDGE_ACTION_LABEL_SET: ReadonlySet<string> = new Set(
  Object.values(PLEDGE_ACTION_LABELS)
);

/** The complete page's header, which must not instruct action on a settled pledge (F4). */
export const PLEDGE_COMPLETE_PAGE_COPY = {
  retryTitle: () => "Complete later pledge",
  retryBlurb: () =>
    "Your bank needs you to finish the later charge in-session. Once completed, we update your pledge automatically.",
  readTitle: () => "This pledge",
  readBlurb: () => "Where this pledge stands, and anything still outstanding on it.",
} as const;

/**
 * EVERY SENTENCE, LABELLED, FOR THE ONE REGISTER NET.
 *
 * The register test iterates this rather than each module separately, so a new surface sentence is
 * policed the moment it is added here — and a sentence added to a component instead of here is the
 * thing code review has to catch, which is why the components below own no string literals a fan reads.
 */
export function collectPledgeSurfaceCopy(): Array<[string, string]> {
  const date = "Nov 9, 2026";
  const panel = PLEDGE_RENEWAL_PANEL_COPY;
  const dash = PLEDGE_DASHBOARD_COPY;
  const card = PLEDGE_CARD_UPDATE_COPY;
  const complete = PLEDGE_COMPLETE_PAGE_COPY;

  const entries: Array<[string, string]> = [
    // The window notices (P5-R7).
    ["window.unassigned", PLEDGE_WINDOW_UNASSIGNED_SENTENCE],
    ["window.closing", PLEDGE_WINDOW_COPY.closing(date)],
    ["window.closed", PLEDGE_WINDOW_COPY.closed(date)],
    ["window.waiting", PLEDGE_WINDOW_COPY.waiting()],

    // The renewal panel, both date branches where it has them.
    ["panel.canRenew", panel.canRenew(date)],
    ["panel.canRenew.noDate", panel.canRenew(null)],
    ["panel.needsReaffirmation.card", panel.needsReaffirmation("card_brand_changed")],
    ["panel.needsReaffirmation.unknown", panel.needsReaffirmation(null)],
    ["panel.chargeFailed", panel.chargeFailed(date)],
    ["panel.chargeFailed.noDate", panel.chargeFailed(null)],
    ["panel.alreadyRenewed", panel.alreadyRenewed(date)],
    ["panel.alreadyRenewed.noDate", panel.alreadyRenewed(null)],
    ["panel.episodeConfirmed", panel.episodeConfirmed()],
    ["panel.windowClosedReopenable", panel.windowClosedReopenable(date)],
    ["panel.windowClosedFinal", panel.windowClosedFinal(date)],
    ["panel.windowClosedFinal.noDate", panel.windowClosedFinal(null)],
    ["panel.settledCharged", panel.settledCharged()],
    ["panel.settledRefunded", panel.settledRefunded()],
    ["panel.settledRevoked", panel.settledRevoked()],
    ["panel.termsElsewhere", panel.termsElsewhere()],
    ["panel.termsLinkLabel", panel.termsLinkLabel()],

    // The dashboard's own sentences.
    ["dashboard.redraftOffer", dash.redraftOffer()],
    ["dashboard.newPledgeOffer", dash.newPledgeOffer()],
    ["dashboard.revokeThenNew", dash.revokeThenNew()],
    ["dashboard.releasePendingWithDate", dash.releasePendingWithDate(date)],
    ["dashboard.releasePendingNoDate", dash.releasePendingNoDate()],
    ["dashboard.expiryNotAssigned", dash.expiryNotAssigned()],
    ["dashboard.feeLabel", dash.feeLabel()],
    ["dashboard.feeTooltip", dash.feeTooltip()],
    ["dashboard.revokeConfirmTitle", dash.revokeConfirmTitle()],
    ["dashboard.revokeConfirmBody", dash.revokeConfirmBody()],
    ["dashboard.confirmationTitle", dash.confirmationTitle()],
    ["dashboard.confirmationBlurb", dash.confirmationBlurb()],
    ["dashboard.receiptTitle", dash.receiptTitle()],
    ["dashboard.receiptBlurb", dash.receiptBlurb()],

    /**
     * The status vocabulary (P5-R11). Eight labels, one per state a pledge can be in, and the only
     * state words this dashboard renders. They are here rather than in the component for the reason
     * the action labels are: a label a component owns is a label the register cannot police.
     */
    ...Object.entries(PLEDGE_STATUS_TAG_LABELS).map(
      ([key, label]) => [`status.${key}`, label] as [string, string]
    ),

    // The card-replacement screen.
    ["card.heading", card.heading()],
    ["card.blurb", card.blurb()],
    ["card.saveButton", card.saveButton()],
    ["card.reassurance", card.reassurance()],
    ["card.saveFailed", card.saveFailed()],
    ["card.saved", card.saved()],
    ["card.stillNeedsReaffirmation", card.stillNeedsReaffirmation()],
    ["card.notReplaceable", card.notReplaceable()],
    ["card.notFound", card.notFound()],
    ["card.preparing", card.preparing()],

    // Every action control's label (F6, round 2). These were inline in the components.
    ...Object.entries(PLEDGE_ACTION_LABELS).map(
      ([key, label]) => [`action.${key}`, label] as [string, string]
    ),

    // The complete page's header.
    ["complete.retryTitle", complete.retryTitle()],
    ["complete.retryBlurb", complete.retryBlurb()],
    ["complete.readTitle", complete.readTitle()],
    ["complete.readBlurb", complete.readBlurb()],
  ];

  // The outcome resolver's headline and detail for every state.
  for (const [kind, copy] of Object.entries(PLEDGE_OUTCOME_COPY)) {
    entries.push([`outcome.${kind}.headline`, copy.headline]);
    entries.push([`outcome.${kind}.detail`, copy.detail]);
  }

  return entries;
}
