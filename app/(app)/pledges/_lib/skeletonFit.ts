import type { PledgeContract } from "@/interfaces/pledge";
import { formatCents, formatConsentDate, formatDate } from "@/lib/pledging/shared";
import { PLEDGE_CONSENT_CLAUSES } from "@/lib/pledging/copy";
import { PLEDGE_REACTIVATION_WINDOW_DAYS } from "@/lib/pledging/renewal";
import { renderPledgeEventDescription } from "@/lib/pledges/eventDescription";
import { explainPledgeWindowNotice, formatPledgeExpiry, resolvePledgeWindowNotice } from "@/lib/pledges/pledgeWindow";
import { panelHasAction, resolveRenewalPanelState, type RenewalPanelState } from "@/lib/pledges/renewalPanelState";
import { PLEDGE_OUTCOME_COPY, resolvePledgeOutcome } from "@/lib/pledges/pledgeOutcome";
import {
  explainRenewalPanelState,
  PLEDGE_ACTION_LABELS,
  PLEDGE_CARD_UPDATE_COPY,
  PLEDGE_COMPLETE_PAGE_COPY,
  PLEDGE_DASHBOARD_COPY,
  PLEDGE_RENEWAL_PANEL_COPY,
} from "@/lib/pledges/pledgeSurfaceCopy";
import type { SkeletonFitVars } from "@/app/_shared/lib/skeletonFit";
import { beneficiaryLabel, getDisbursementSummary, hasSendNowPortion, pledgeMoreOffer } from "./pledgeView";
import { sharedRowLines, textLines, textWidth, type Type } from "@/app/_shared/lib/textLines";

/**
 * THE PLEDGES DASHBOARD'S SKELETON FIT — the values the shared skeleton fit
 * (`app/_shared/lib/skeletonFit.ts`, the mechanism and why) writes for one fan: how many pledge
 * cards the list skeleton shows and how tall each one's variable part is, and the heights of the
 * detail card's variable parts for the pledge the dashboard selects (the `?pledge=` deep link when
 * it is the fan's, else the first). The page is per viewer, so the viewer hole computes it
 * (`viewerHoles.tsx`) from the fan's own rows. It states layout numbers only: no amount, name or
 * id reaches the page.
 *
 * Each value is a height in px for two tiers: phone (below `sm`, measured at 390) and wide
 * (`sm` up, measured at 1440). Line counts are guessed from the text (`app/_shared/lib/textLines.ts`); every other
 * height is the layout's own, measured on the rendered dashboard (`PledgesDashboard`,
 * `PledgeRenewalPanel`), so a change there changes the constants here.
 */

export const PLEDGES_FIT_ROOT = "[data-pledges-page]";
/** Each fit hole's `<style id>`, unique on the page: its rule applies once that `<style>` is in place (`fitRoot`). */
export const PLEDGES_FIT_ID = "fpl";

/** Lays the cards out (`PledgesFrame`): every answer of the fit hole sets it, a fit or none. */
export const FIT_LANDED = { "--sk-g": "grid" } as const;

/** List cards drawn one by one; the rest are one block of card-height bones. */
export const PLEDGE_SLOTS = 3;

type Tier = 0 | 1;
const TIERS: readonly Tier[] = [0, 1];
const SUFFIX = ["m", "d"] as const;

/** Text box widths, px, per tier: a list card's inside, the detail card's content, a box inside it. */
const WIDTH = { card: [274, 501], detail: [308, 428], box: [274, 394] } as const;

const XS: Type = { px: 12 };
const SM: Type = { px: 14 };
const SM_MEDIUM: Type = { px: 14, medium: true };
const AMOUNT: Type = { px: 18, medium: true };

/** A list card with no notes: its border and padding, the pair, the beneficiary, one amount line, the footer. */
export const CARD_BASE = 195;
/** `space-y-4` between cards. */
const CARD_GAP = 16;

export type DetailInput = {
  pledge: PledgeContract;
  /** The timeline's descriptions, as stored. */
  events: readonly string[];
};

/** A list card's height over `CARD_BASE`: the amount line's wrap, the disbursement line, the window notice. */
export function cardExtra(pledge: PledgeContract, now: string, tier: Tier): number {
  const width = WIDTH.card[tier];
  const amountWidth = textWidth(formatCents(pledge.total_amount_cents), AMOUNT);
  const middle = hasSendNowPortion(pledge)
    ? `${formatCents(pledge.send_now_amount_cents)} now · ${formatCents(pledge.send_later_amount_cents)} later`
    : "charged only if the episode is published";
  const expiry = formatPledgeExpiry(pledge.expires_at);
  const rowLines = sharedRowLines({ text: middle, type: XS }, expiry ? { text: `exp ${expiry}`, type: XS } : null, width - amountWidth - (expiry ? 32 : 16));
  let extra = rowLines > 1 ? 8 + 16 * rowLines - 28 : 0;

  const summary = getDisbursementSummary(pledge);
  if (summary) extra += 4 + 16 * textLines(summary, width, XS);
  const notice = resolvePledgeWindowNotice(pledge, now);
  if (notice) {
    const text = explainPledgeWindowNotice(notice);
    extra += notice.kind === "waiting" ? 8 + 16 * textLines(text, width, XS) : 30 + 16 * textLines(text, width - 26, XS);
  }
  return Math.round(extra);
}

/** The renewal panel's height, or 0 when it renders nothing (`PledgeRenewalPanel`). */
function renewalHeight(pledge: PledgeContract, now: string, tier: Tier): number {
  const state: RenewalPanelState = resolveRenewalPanelState(pledge, now, PLEDGE_REACTIVATION_WINDOW_DAYS);
  if (state.kind === "not_applicable") return 0;
  const inner = WIDTH.box[tier];
  const expiresAt = "expiresAt" in state ? state.expiresAt : null;
  let height = 34 + 20 * textLines(explainRenewalPanelState(state, formatPledgeExpiry(expiresAt)), inner - 24, SM_MEDIUM);
  if (state.kind === "charge_failed" && (state.canUpdateCard || state.canRetry)) {
    const button = (label: string) => 48 + textWidth(label, SM_MEDIUM);
    const buttons = [state.canUpdateCard && button(PLEDGE_ACTION_LABELS.updateCard), state.canRetry && button(PLEDGE_ACTION_LABELS.completeCharge)].filter(
      (w): w is number => typeof w === "number",
    );
    height += 12 + (buttons.length === 2 && buttons[0] + 8 + buttons[1] > inner ? 72 : 32);
  }
  const offered =
    (state.kind === "can_renew" || state.kind === "needs_reaffirmation" || (state.kind === "window_closed" && state.canReactivate)) && expiresAt;
  if (panelHasAction(state) && offered) {
    const clauses = [PLEDGE_CONSENT_CLAUSES.charge(formatConsentDate(expiresAt)), PLEDGE_CONSENT_CLAUSES.revocation()];
    height += 12 + clauses.reduce((sum, clause) => sum + 16 * textLines(clause, inner, XS), 0) + 6 * (clauses.length - 1);
    height += 8 + 16 * textLines(`${PLEDGE_RENEWAL_PANEL_COPY.termsElsewhere()} ${PLEDGE_RENEWAL_PANEL_COPY.termsLinkLabel()}.`, inner, XS);
    height += 12 + 16 * textLines("I have read these terms and I confirm them.", inner - 21, XS);
    height += 12 + 40;
  }
  return height;
}

/** The detail card's variable parts for one pledge: the amounts box, the offer's sentence, the release box, the renewal panel, the timeline's rows. */
export function detailParts(input: DetailInput, now: string, tier: Tier) {
  const { pledge } = input;
  const content = WIDTH.detail[tier];
  const box = WIDTH.box[tier];

  const rows = hasSendNowPortion(pledge) ? 6 : 5;
  const organization = sharedRowLines({ text: "Recipient organization", type: SM }, { text: beneficiaryLabel(pledge), type: SM_MEDIUM }, box - 16);
  const amounts = 110 + 20 * (rows - 1) + 20 * organization + 8 * (rows - 1);

  const offer = pledgeMoreOffer(pledge).explanation;
  const explanation = offer ? 16 * textLines(offer, content, XS) : 0;

  const expiry = formatPledgeExpiry(pledge.expires_at);
  const release = pledge.release_verified_at
    ? `Release verified on ${formatDate(pledge.release_verified_at)}.${pledge.episode_url ? " View episode." : ""}`
    : expiry
      ? PLEDGE_DASHBOARD_COPY.releasePendingWithDate(expiry)
      : PLEDGE_DASHBOARD_COPY.releasePendingNoDate();

  const timeline = input.events.reduce(
    (sum, description, i) => sum + (i > 0 ? 12 : 0) + 46 + 20 * textLines(renderPledgeEventDescription(description), content - 26, SM_MEDIUM),
    0,
  );

  return {
    amounts,
    explanation,
    release: 34 + 20 * textLines(release, box, SM),
    renewal: renewalHeight(pledge, now, tier),
    timeline,
  };
}

/** The detail skeleton's defaults (`PledgeDetailSkeleton`), per part: what the fit leaves unset. */
export const DETAIL_DEFAULTS = { amounts: 242, explanation: 0, release: 94, renewal: 0, timeline: 66 } as const;
const DETAIL_VARS = { amounts: "a", explanation: "x", release: "r", renewal: "p", timeline: "t" } as const;

/**
 * The fit for one fan: `pledges` as the dashboard lists them, `detail` the selected pledge's row and
 * timeline (null when there is none), `now` the clock the notices are computed against.
 */
export function pledgesFitVars(pledges: readonly PledgeContract[], detail: DetailInput | null, now: string): SkeletonFitVars {
  const vars: SkeletonFitVars = { ...FIT_LANDED };
  if (pledges.length === 0) {
    // The list's and the detail's empty notices replace both skeletons.
    vars["--sk-pe"] = "block";
    vars["--sk-pk"] = "none";
    return vars;
  }
  pledges.slice(0, PLEDGE_SLOTS).forEach((pledge, i) => {
    if (i > 0) vars[`--sk-l${i + 1}`] = "block";
    for (const tier of TIERS) {
      const extra = cardExtra(pledge, now, tier);
      if (extra) vars[`--sk-l${i + 1}${SUFFIX[tier]}`] = extra;
    }
  });
  const rest = pledges.slice(PLEDGE_SLOTS);
  if (rest.length) {
    vars["--sk-lr"] = "block";
    for (const tier of TIERS) {
      vars[`--sk-lr${SUFFIX[tier]}`] = rest.reduce((sum, pledge, i) => sum + (i > 0 ? CARD_GAP : 0) + CARD_BASE + cardExtra(pledge, now, tier), 0);
    }
  }
  if (detail) {
    for (const tier of TIERS) {
      const parts = detailParts(detail, now, tier);
      for (const key of Object.keys(DETAIL_VARS) as (keyof typeof DETAIL_VARS)[]) {
        if (parts[key] !== DETAIL_DEFAULTS[key]) vars[`--sk-d${DETAIL_VARS[key]}${SUFFIX[tier]}`] = parts[key];
      }
    }
  }
  return vars;
}

/*
 * THE PER-PLEDGE SCREENS (`/pledges/[id]/complete`, `/update-card`): the same fit for one pledge,
 * on `[data-pledge-screen]`. Their skeleton (`PledgeScreenSkeleton`) draws the header, the summary
 * box and the box under it (the outcome, the refusal, or the secure form's "Preparing" line, which
 * Stripe's form replaces after load); the fit sizes the blurb, the summary and that box, or swaps in
 * the not-found box when the pledge is not the fan's.
 */

export const PLEDGE_SCREEN_FIT_ROOT = "[data-pledge-screen]";
/** Each fit hole's `<style id>`, unique on the page: its rule applies once that `<style>` is in place (`fitRoot`). */
export const PLEDGE_SCREEN_FIT_ID = "fps";
export type PledgeScreen = "complete" | "update-card";

/** Widths per tier: the header's blurb (`max-w-2xl`) and a box inside the card. */
const SCREEN_WIDTH = { blurb: [358, 672], box: [274, 620] } as const;
const BASE: Type = { px: 16, medium: true };

/** A complete screen whose pledge needs the in-session charge (`CompletePledge` `showRetryState`). */
const retrying = (pledge: PledgeContract) => pledge.conditional_status === "failed" && pledge.send_later_amount_cents > 0;

/** The header's blurb height: the retry blurb only for a pledge in the retry state. */
function blurbHeight(screen: PledgeScreen, pledge: PledgeContract | null, tier: Tier): number {
  const blurb =
    screen === "update-card"
      ? PLEDGE_CARD_UPDATE_COPY.blurb()
      : pledge && retrying(pledge)
        ? PLEDGE_COMPLETE_PAGE_COPY.retryBlurb()
        : PLEDGE_COMPLETE_PAGE_COPY.readBlurb();
  return 20 * textLines(blurb, SCREEN_WIDTH.blurb[tier], SM);
}

/** The screen's variable parts for one pledge: the blurb, the summary box, the box under it. */
export function screenParts(screen: PledgeScreen, pledge: PledgeContract, tier: Tier) {
  const box = SCREEN_WIDTH.box[tier];
  const organization = screen === "update-card" ? beneficiaryLabel(pledge) : (pledge.recipient_organization_name ?? "");
  const summary =
    34 +
    24 * textLines(`${pledge.guest_name} on ${pledge.podcast_name}`, box, BASE) +
    4 +
    (organization ? 20 * textLines(organization, box, SM) : 0) +
    16 +
    (tier === 0 ? 100 : 44);

  let below: number;
  if (screen === "update-card") {
    below = pledge.allowed_actions?.can_update_card
      ? 34 + 20 * textLines(PLEDGE_CARD_UPDATE_COPY.preparing(), box, SM)
      : 34 + 20 * textLines(`${PLEDGE_CARD_UPDATE_COPY.notReplaceable()} Open this pledge.`, box, SM);
  } else if (retrying(pledge)) {
    below = 54;
  } else {
    const outcome = resolvePledgeOutcome({ status: pledge.status, conditionalStatus: pledge.conditional_status, reaffirmationRequiredAt: pledge.reaffirmation_required_at });
    const copy = PLEDGE_OUTCOME_COPY[outcome.kind];
    below = 34 + 20 * textLines(copy.headline, box, SM_MEDIUM) + 4 + 20 * textLines(copy.detail, box, SM) + 12 + 20;
  }
  return { blurb: blurbHeight(screen, pledge, tier), summary, below };
}

/** Shows the screen's skeleton (`PledgeScreenSkeleton`): every answer of the fit hole sets it. */
export const SCREEN_FIT_LANDED = { "--sk-sv": "visible" } as const;

/** The screen skeleton's defaults (`PledgeScreenSkeleton`), per part: the blurb per screen and tier
 *  (the read blurb on the complete screen), so a visitor with no fit already has the right header. */
export const SCREEN_DEFAULTS = { blurb: { complete: [40, 20], "update-card": [60, 40] }, summary: 142, below: 110 } as const;
const screenDefault = (screen: PledgeScreen, key: keyof typeof SCREEN_VARS, tier: Tier): number =>
  key === "blurb" ? SCREEN_DEFAULTS.blurb[screen][tier] : SCREEN_DEFAULTS[key];
const SCREEN_VARS = { blurb: "h", summary: "s", below: "b" } as const;

/** The fit for one per-pledge screen: `pledge` is the fan's pledge, or null when it is not theirs (not found). */
export function pledgeScreenFitVars(screen: PledgeScreen, pledge: PledgeContract | null): SkeletonFitVars {
  const vars: SkeletonFitVars = { ...SCREEN_FIT_LANDED };
  if (!pledge) {
    vars["--sk-pe"] = "block";
    vars["--sk-pk"] = "none";
    return vars;
  }
  for (const tier of TIERS) {
    const parts = screenParts(screen, pledge, tier);
    for (const key of Object.keys(SCREEN_VARS) as (keyof typeof SCREEN_VARS)[]) {
      if (parts[key] !== screenDefault(screen, key, tier)) vars[`--sk-s${SCREEN_VARS[key]}${SUFFIX[tier]}`] = parts[key];
    }
  }
  return vars;
}

