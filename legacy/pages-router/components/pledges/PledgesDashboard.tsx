import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
// `RefreshCw` and `AlertTriangle` went with the rose failed-charge box: the renewal panel owns that
// state now (P5-R8) and brings its own icons.
import { ExternalLink, FileText, HelpCircle, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { GoldRingAvatar, GreenRingAvatar } from "@/components/v3/V3Primitives";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import {
  useUserPledgeDetail,
  useUserPledges,
  useVerifiedOrganizations,
} from "@/hooks/usePledges";
import type { PledgeContract } from "@/interfaces/pledge";
import { useAuthState } from "@/hooks/useAuthState";
import { formatCents, formatDate } from "@/lib/pledging/shared";
import { renderPledgeEventDescription } from "@/components/pledges/eventDescription";
import { PledgeRenewalPanel } from "@/components/pledges/PledgeRenewalPanel";
import {
  explainPledgeWindowNotice,
  formatPledgeExpiry,
  resolvePledgeWindowNotice,
} from "@/components/pledges/pledgeWindow";
import { pledgeActions } from "@/components/pledges/pledgeActions";
import {
  PLEDGE_ACTION_LABELS,
  PLEDGE_DASHBOARD_COPY,
} from "@/components/pledges/pledgeSurfaceCopy";
import {
  resolvePledgeStatusTag,
  resolvePledgeTagKey,
} from "@/components/pledges/pledgeStatusTag";
import { generateGuestPath } from "@/utils/utils";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import { toast as sonnerToast } from "sonner";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { PLEDGE_DEEP_LINK_PARAM, readPledgeDeepLinkId } from "./deepLink";
import { usePledgeCommunications } from "./usePledgeCommunications";
import { PledgeCommunicationsList } from "./PledgeCommunicationsList";

import Image from "next/image";
/**
 * D4: the fan never picks the beneficiary, so "No organization selected" was a
 * claim about an action they were never offered. It is also read from the
 * pledge's OWN snapshot column rather than the nomination's current assignment,
 * because this dashboard has to show what was authorized, not what an admin may
 * have changed the assignment to since.
 */
function beneficiaryLabel(pledge: { recipient_organization_name?: string | null }): string {
  return pledge.recipient_organization_name ?? "No beneficiary was set for this nomination";
}

/**
 * Under conditional-only (D1) `send_now_amount_cents` is 0 on every new pledge,
 * so a "Send now" row is structurally an empty $0 line. Legacy rows written
 * before D1 do carry one, and for those it is real history worth showing.
 */
function hasSendNowPortion(pledge: { send_now_amount_cents: number }): boolean {
  return pledge.send_now_amount_cents > 0;
}

/**
 * Whether money has actually moved on this pledge. It is the ONE question that decides whether the
 * artifact a backer opens is a receipt (a record of a charge, and of a donation directed with it) or
 * a confirmation (a record of what they authorized). A refunded pledge was charged, so its record is
 * still a receipt.
 */
function isChargedPledge(pledge: {
  status: string;
  conditional_status: string;
  send_now_amount_cents: number;
}): boolean {
  const key = resolvePledgeTagKey(pledge);
  return key === "charged" || key === "refunded";
}

/**
 * THE STATE VOCABULARY LIVES IN `pledgeStatusTag.ts` NOW, and there is exactly one tag per pledge.
 *
 * What used to be here: `getDisplayStatus` + `getStatusLabel` + `getStatusClassName` producing a
 * badge, `getLaterStatusLabel` producing a sub-line beside it, and the detail pane rendering that
 * same sub-line a third time inside its own box. On a live pledge that read "Active" next to
 * "Awaiting the episode" -- two words for one state, one of which ("Active") describes the row
 * rather than the money, and neither of which a fan can act on. The badge also carried an emoji
 * ("Pledge Released 🎉"), which d7 bans outright.
 *
 * The resolver is a pure function of the (status, conditional_status) pair the database stores, so
 * the tag cannot disagree with the row, and its eight labels are collected into the copy register.
 */

/**
 * THE NOMINATION'S OWN PAGE, built the way the rest of the app builds one.
 *
 * `generateGuestPath` is the SLUG-FIRST house helper: guest routes are canonical on `profiles.slug`
 * and handle URLs 308-redirect, so a handle is the legacy branch rather than the address. It also
 * returns null when there is neither, which is the case that matters here -- a podcast-level pledge
 * has no nominee at all, and the previous inline builder produced `/guests/Unknown` for it, a URL
 * with a person-shaped segment naming nobody.
 *
 * `PledgeContract` carries no nominee slug TODAY (only `nominee_profile_id` and the legacy handle),
 * so the slug goes in as null and the handle answers. The moment the contract gains one, this call
 * site prefers it with no other change.
 */
function guestPath(pledge: { podcast_slug: string; guest_x_handle?: string | null }): string | null {
  return generateGuestPath(pledge.podcast_slug, {
    slug: null,
    x_handle: pledge.guest_x_handle ?? null,
  });
}

function nominationHref(pledge: {
  podcast_slug: string;
  guest_x_handle?: string | null;
}): string {
  return guestPath(pledge) ?? `/podcasts/${pledge.podcast_slug}`;
}

/**
 * The same page, landing ON the pledge flow rather than near it.
 *
 * `#pledge` is the nomination page's own deep link (AR-2), read by `useEngageHashTrigger`. It is
 * DELIBERATELY OMITTED from the show-level fallback: that hook refuses a pledge intent without a
 * nominee and consumes the hash, so appending it there would produce a link that silently does
 * nothing.
 */
function pledgeEntryHref(pledge: {
  podcast_slug: string;
  guest_x_handle?: string | null;
}): string {
  const guestUrl = guestPath(pledge);
  return guestUrl ? `${guestUrl}#pledge` : `/podcasts/${pledge.podcast_slug}`;
}

/**
 * `daysSince(created_at)` USED TO LIVE HERE AND IS DELETED (P5-R7).
 *
 * It drove two banners at 60 and 170 days of AGE, and the defect is the ANCHOR (F9). Both numbers are
 * 180-day landmarks on a 90-day window, and both were measured from `created_at`, which is the one
 * column a renewal does not move — so age and deadline come apart precisely when the deadline changes.
 *
 * That single wrong anchor is wrong in both directions. On a pledge that is never renewed, day 170 is
 * not reached before the window closes, so the red "release window is almost up" warning never fired
 * for anyone. On a RENEWED pledge it IS reached, at `(confirmed, active)` — a renewal can carry a
 * pledge to roughly day 179 of the 180-day ceiling — so the same warning fired for a pledge whose
 * window had just been extended. Day 60 simply fired at a point with no relationship to the deadline.
 *
 * `resolvePledgeWindowNotice` replaces both, anchored on the window's own column and thresholded on
 * the day the first renewal reminder is sent, so the page and the email cannot disagree.
 */


/**
 * `getLaterStatusLabel` IS DELETED (P5-R11), and so is the box in the detail pane that rendered it.
 *
 * It was a second state vocabulary running beside the badge: "Awaiting the episode" under "Active",
 * "Revoked" under a badge that also said "Revoked", "Lapsed, never charged" under "Expired". Its
 * only real content was the send-now/whole-pledge distinction, which the tag resolver keeps (a
 * legacy row that captured money reads "Charged"), and the "later charge" framing it used is exactly
 * the pre-D1 vocabulary the rest of this surface had already stopped using.
 */

/**
 * One-line disbursement summary for the pledge card. Shows the latest
 * "Sent $X to {org} on {date}" lines per portion when available. Keeps the
 * card compact — full timeline lives in the detail view.
 */
function getDisbursementSummary(pledge: {
  recipient_organization_name?: string | null;
  send_now_disbursed_at?: string | null;
  send_later_disbursed_at?: string | null;
}): string | null {
  const org = pledge.recipient_organization_name ?? "the beneficiary";
  const parts: string[] = [];
  if (pledge.send_now_disbursed_at) {
    parts.push(`Send-now directed to ${org} on ${formatDate(pledge.send_now_disbursed_at)}`);
  }
  if (pledge.send_later_disbursed_at) {
    parts.push(`Send-later directed to ${org} on ${formatDate(pledge.send_later_disbursed_at)}`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * The list box rendered NOTHING when there were no pledges: an empty bordered
 * card with no text at all, while its sibling "Pledge detail" box carried its
 * explainer. Signed out, which is how the page renders for anyone who is not
 * logged in, that blank box was the entire surface.
 *
 * The four states are distinguished rather than collapsed, because "sign in",
 * "still loading" and "you have none" are three different instructions and only
 * one of them is true at a time. Collapsing them into one empty sentence is how a
 * dashboard ends up telling a signed-out visitor they have no pledges.
 */
function PledgeListEmptyState({
  authLoaded,
  userSignedIn,
  isLoading,
}: {
  authLoaded: boolean;
  userSignedIn: boolean;
  isLoading: boolean;
}) {
  const message = !authLoaded
    ? "Checking your account."
    : !userSignedIn
      ? "Sign in to see the pledges you have made."
      : isLoading
        ? "Loading your pledges."
        : "You have not pledged to a nomination yet. Pledges you make will appear here.";

  return (
    <div
      className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-white/10 dark:text-gray-400"
      data-testid="pledge-list-empty"
    >
      {message}
    </div>
  );
}

export function PledgesDashboard() {
  const router = useRouter();
  const engage = useNominateFlow();
  /**
   * The pledge takeover is always reachable now — there is no cutover flag left
   * to gate it on (the nominate flow is the only flow). Kept as its own name
   * rather than inlined `true` because it reads as an intentional statement at
   * every call site below, not a stray literal.
   */
  const takeoverAvailable = true;
  const { pledges, cancelLaterCharge, isLoading: pledgesLoading, mutate } = useUserPledges();
  const { userSignedIn, isLoaded: authLoaded } = useAuthState();
  const [selectedPledgeId, setSelectedPledgeId] = useState<string | null>(pledges[0]?.id ?? null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  /** P5-R11: revoking is terminal and money-shaped, so it asks once. See the dialog at the foot. */
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const { pledge: selectedPledge, events, transactions } = useUserPledgeDetail(selectedPledgeId);
  /**
   * Held until the confirmation dialog opens: a null id keeps the query from firing, so the
   * list costs one request when a fan asks for it rather than one per pledge on
   * every dashboard load.
   */
  const communications = usePledgeCommunications(receiptOpen ? selectedPledgeId : null);

  /**
   * THE BENEFICIARY'S LOGO, WHICH THE PLEDGE ROW DOES NOT CARRY.
   *
   * A pledge snapshots its beneficiary's NAME and EIN (that is what the consent named), never its
   * artwork, so the mark has to be resolved against the verified-organization directory. That
   * directory is one public, cached read shared with every other surface that shows an organization,
   * which is why this reads the existing hook rather than adding a field to the pledge payload.
   *
   * A pledge whose organization is not in the directory, or which has no logo, renders initials in
   * the same green ring. Absence degrades; it never borrows another organization's mark.
   */
  const { organizations } = useVerifiedOrganizations();
  const beneficiaryLogos = useMemo(() => {
    const byId = new Map<string, string>();
    for (const organization of organizations) {
      if (organization.image_url) byId.set(organization.id, organization.image_url);
    }
    return byId;
  }, [organizations]);

  /**
   * every.org logos are Cloudinary-hosted and `res.cloudinary.com` is not a trusted CDN, so every one
   * goes through the proxy. The fallback is EMPTY rather than the default podcast placeholder: this
   * is an organization's mark, and the house default would put podcast artwork on a charity (g66).
   */
  const beneficiaryLogoUrl = (pledge: {
    recipient_organization_id?: string | null;
  }): string | null => {
    const raw = pledge.recipient_organization_id
      ? beneficiaryLogos.get(pledge.recipient_organization_id)
      : undefined;
    if (!raw) return null;
    return getProxiedImageUrl(raw, { fallback: "" }) || null;
  };

  /**
   * THE CLOCK IS READ IN RENDER, AND THAT IS SAFE HERE for one specific reason worth writing down:
   * `useUserPledges` keys on an access token resolved in an effect, so the list is empty on the
   * server render and on the first client render. Every render that has a pledge to draw a window
   * notice for is therefore post-mount, and there is no server-rendered value for it to disagree
   * with (the g116 class). It is not frozen into state because a dashboard left open across a
   * threshold should catch up on its next render rather than hold a stale sentence.
   */
  const now = new Date().toISOString();

  /**
   * P5-R8. The server's eight flags, read once for the pledge on screen. Every affordance in the
   * detail pane branches on these rather than on a status pair it re-derives, so a control and the
   * route behind it cannot disagree. `pledgeActions` fails closed for a contract that carries none.
   */
  const selectedActions = pledgeActions(selectedPledge);

  /**
   * `?pledge=<id>` preselects, which is what makes the in-app pledge notification
   * href land on the pledge it is about instead of on whichever row happens to be
   * first. An id that is not in the list is ignored, and the default below still
   * runs, so a stale link degrades to the normal dashboard.
   */
  useEffect(() => {
    const requestedId = readPledgeDeepLinkId(router.query[PLEDGE_DEEP_LINK_PARAM]);
    if (!requestedId) return;
    if (!pledges.some((pledge) => pledge.id === requestedId)) return;
    setSelectedPledgeId(requestedId);
  }, [router.query, pledges]);

  useEffect(() => {
    if (!selectedPledgeId && pledges[0]?.id) {
      setSelectedPledgeId(pledges[0].id);
    }
  }, [pledges, selectedPledgeId]);

  /**
   * "PLEDGE MORE" OPENS THE TAKEOVER (P5-R4), through the same seam every other pledge entry uses.
   *
   * It used to call `engage.open({ intent: START_CAMPAIGN })`, and NEITHER of that intent's
   * destinations has a pledge step: under the cutover flag it routes to the vote/comment/rally journey,
   * and without it to `DEFAULT_ENGAGE_STEPS`. So the button was a dead end since it shipped, sending a
   * fan who had already voted and pledged into a voting flow.
   *
   * `ENGAGE_INTENTS.PLEDGE` is a `NOMINATE_FLOW_ONLY_INTENT`, so the seam REFUSES it rather than
   * falling through when the flag is off. That refusal is belt-and-braces: this control is gated on the
   * same flag, so it should not render at all. Two gates on one flag rather than one, because a second
   * door opening onto the wrong room is the failure the seam exists to prevent.
   */
  const openPledgeTakeover = (pledge: PledgeContract) => {
    engage.open({
      intent: ENGAGE_INTENTS.PLEDGE,
      initialSpeaker: {
        id: pledge.nominee_profile_id ?? undefined,
        x_handle: pledge.guest_x_handle ?? undefined,
        first_name: pledge.guest_name,
        image_url: pledge.guest_image_url ?? undefined,
      } as NonNullable<Parameters<typeof engage.open>[0]["initialSpeaker"]>,
      initialPodcast: {
        id: pledge.podcast_id,
        name: pledge.podcast_name,
        slug: pledge.podcast_slug,
        image_url: pledge.podcast_image_url ?? undefined,
      } as NonNullable<Parameters<typeof engage.open>[0]["initialPodcast"]>,
    });
  };

  /**
   * WHAT THE CONTROL OFFERS, DERIVED FROM `can_pledge_more`'s THREE CASES (P5-R3, P5-R8).
   *
   * The flag is not a yes/no about one action: `getAllowedActions` computes it from the SLOT, and the
   * three cases it distinguishes are three different offers.
   *
   *  - A PENDING DRAFT is a redraft. That machinery is already honest, because a material redraft clears
   *    the affirmation and supersedes the consent, so "change" is exactly what happens.
   *  - A PLEDGE OCCUPYING THE SLOT gets NO CONTROL. The slot index refuses a second one with a 23505 no
   *    fan can interpret, so a button here would be a promise the database breaks.
   *  - ANYTHING TERMINAL has released the slot, so a new pledge is precisely what is available.
   *
   * The old copy said "revoke this pledge and make a new one" for every non-pending case, which is false
   * on the very screen it rendered on whenever revoking is unavailable: `can_cancel_later` is false for
   * `scheduled_for_charge` and `charging`, so the sentence instructed an action the disabled button
   * beside it refused. The rule is stated only where it is actionable.
   */
  type PledgeMoreOffer =
    | { control: "redraft" | "new"; label: string; explanation: string }
    | { control: "none"; explanation: string | null };

  const pledgeMoreOffer = (pledge: PledgeContract): PledgeMoreOffer => {
    const actions = pledgeActions(pledge);

    if (!actions.can_pledge_more) {
      return {
        control: "none",
        explanation: actions.can_cancel_later ? PLEDGE_DASHBOARD_COPY.revokeThenNew() : null,
      };
    }

    if (pledge.status === "pending") {
      return {
        control: "redraft",
        label: PLEDGE_ACTION_LABELS.changePledge,
        explanation: PLEDGE_DASHBOARD_COPY.redraftOffer(),
      };
    }

    return {
      control: "new",
      label: PLEDGE_ACTION_LABELS.startNewPledge,
      explanation: PLEDGE_DASHBOARD_COPY.newPledgeOffer(),
    };
  };

  return (
    /*
     * One provider for the page, so every tooltip on it shares one delay and one open group. The fee
     * explainer appears twice (the detail pane and the confirmation dialog) and both live inside it.
     */
    <TooltipProvider delayDuration={150}>
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight text-gray-900 dark:text-white">Pledges</h1>
        <p className="max-w-2xl text-sm text-gray-500 dark:text-gray-400">
          Every pledge you have made, what it is waiting on, and what happens to the money.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card className="border border-gray-200/70 bg-white/90 shadow-sm dark:border-white/10 dark:bg-[#0e0b16]">
          <CardHeader>
            <CardTitle className="text-lg font-semibold">Active and recent pledges</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {pledges.length === 0 && (
              <PledgeListEmptyState
                authLoaded={authLoaded}
                userSignedIn={userSignedIn}
                isLoading={Boolean(pledgesLoading)}
              />
            )}
            {pledges.map((pledge) => {
              const tag = resolvePledgeStatusTag(pledge);
              const disbursementSummary = getDisbursementSummary(pledge);
              const isSelected = selectedPledgeId === pledge.id;
              const windowNotice = resolvePledgeWindowNotice(pledge, now);
              const expiresAtLabel = formatPledgeExpiry(pledge.expires_at);

              return (
                /*
                 * THE CARD IS A DIV WRAPPING A BUTTON, not a button (P5-R11). It has to carry a LINK
                 * now ("Pledge more"), and an anchor inside a button is invalid markup that browsers
                 * resolve inconsistently -- so the selection target is an inner button covering
                 * everything above the actions row, and the link is its sibling.
                 */
                <div
                  key={pledge.id}
                  data-pledge-card={pledge.id}
                  className={`rounded-xl border p-4 transition ${
                    isSelected
                      ? "border-violet-500/40 bg-violet-500/5"
                      : "border-gray-200/70 bg-white hover:border-violet-500/20 dark:border-white/10 dark:bg-white/[0.02]"
                  }`}
                >
                <button
                  type="button"
                  onClick={() => setSelectedPledgeId(pledge.id)}
                  className="w-full text-left"
                  aria-pressed={isSelected}
                >
                  {/* Speaker → Podcast visual pairing */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <GoldRingAvatar name={pledge.guest_name} imageUrl={pledge.guest_image_url} size="sm" />
                      <BlinkerArrow size="sm" />
                      <div className="flex-shrink-0 rounded-lg p-[1.5px]" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
                        <div className="rounded-[6px] bg-white p-[2px] dark:bg-[#0e0b16]">
                          {pledge.podcast_image_url ? (
                            <Image src={pledge.podcast_image_url} alt={pledge.podcast_name} width={28} height={28} sizes="28px" className="h-7 w-7 rounded-[4px] object-cover" />
                          ) : (
                            <div className="flex h-7 w-7 items-center justify-center rounded-[4px] bg-gray-800 text-[10px] font-bold text-gray-400">
                              {pledge.podcast_name.charAt(0)}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                          {pledge.guest_name}
                        </div>
                        <div className="truncate text-xs text-gray-500 dark:text-gray-400">
                          {pledge.podcast_name}
                        </div>
                      </div>
                    </div>
                    {/*
                      ONE TAG. See `pledgeStatusTag.ts` for the vocabulary and for what used to sit
                      beside it.
                    */}
                    <Badge
                      variant="outline"
                      data-pledge-tag={tag.key}
                      className={`flex-shrink-0 ${tag.className}`}
                    >
                      {tag.label}
                    </Badge>
                  </div>

                  {/*
                    THE BENEFICIARY, WITH ITS OWN MARK (P5-R11). It was a line of muted grey text
                    sharing a row with a second status word. The money's destination is the thing this
                    card is about after the pairing, so it gets the app's green ring -- the same
                    language the pledge flow's own money-flow row uses, alongside the gold speaker ring
                    and the violet podcast border.
                  */}
                  <div className="mt-3 flex items-center gap-2">
                    <GreenRingAvatar
                      name={pledge.recipient_organization_name ?? "Beneficiary"}
                      imageUrl={beneficiaryLogoUrl(pledge)}
                      size="sm"
                    />
                    <span className="min-w-0 truncate text-xs text-gray-500 dark:text-gray-400">
                      {beneficiaryLabel(pledge)}
                    </span>
                  </div>
                  {disbursementSummary && (
                    <div className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">{disbursementSummary}</div>
                  )}

                  {/* Amounts row */}
                  <div className="mt-3 flex items-baseline gap-4 text-sm">
                    <span className="text-lg font-bold text-gray-900 dark:text-white">
                      {formatCents(pledge.total_amount_cents)}
                    </span>
                    <span className="text-xs text-gray-400 dark:text-gray-500">
                      {hasSendNowPortion(pledge)
                        ? `${formatCents(pledge.send_now_amount_cents)} now · ${formatCents(pledge.send_later_amount_cents)} later`
                        : "charged only if the episode is published"}
                    </span>
                    {/*
                      The row's date or nothing at all (P5-R7). An "exp" chip with a synthesized
                      date beside a money figure is the most quietly wrong thing this card could
                      say, so an unassigned window drops the chip and the banner below carries the
                      explanation instead of the chip carrying a placeholder.
                    */}
                    {expiresAtLabel && (
                      <span className="ml-auto text-xs text-gray-400 dark:text-gray-500">
                        exp {expiresAtLabel}
                      </span>
                    )}
                  </div>

                  {/*
                    F13. THE `waiting` STATE IS A SUB-LINE, NOT A BANDED CALLOUT, and that is a decision
                    rather than a styling accident. `waiting` is the ordinary state of every live pledge,
                    so banding it gave a violet block to every row on the page and spent the reader's
                    attention on the one state that needs none — while the three states that DO need
                    attention (an unassigned window, a closing one, a closed one) lost their contrast by
                    looking like everything else. The band is reserved for those three; `waiting` gets
                    the muted line the beneficiary and status sub-lines already use.
                  */}
                  {windowNotice && windowNotice.kind === "waiting" && (
                    <div
                      data-pledge-window-notice="waiting"
                      data-testid="pledge-list-window-notice-waiting"
                      className="mt-2 text-xs text-gray-500 dark:text-gray-400"
                    >
                      {explainPledgeWindowNotice(windowNotice)}
                    </div>
                  )}
                  {windowNotice && windowNotice.kind !== "waiting" && (
                    <div
                      data-pledge-window-notice={windowNotice.kind}
                      data-testid={`pledge-list-window-notice-${windowNotice.kind}`}
                      className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
                        windowNotice.kind === "unassigned"
                          ? "border-red-500/20 bg-red-500/[0.06] text-red-600 dark:text-red-300"
                          : windowNotice.kind === "closing"
                            ? "border-amber-500/20 bg-amber-500/[0.06] text-amber-600 dark:text-amber-300"
                            : // `closed`: past tense, and the same slate the revoked and canceled badges
                              // use, so a closed pledge does not read as an alarm to act on.
                              "border-slate-500/20 bg-slate-500/[0.06] text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {explainPledgeWindowNotice(windowNotice)}
                    </div>
                  )}
                </button>

                {/*
                  "PLEDGE MORE", ON EVERY CARD (P5-R11). A backer who wants to add to a nomination had
                  to select the row, read the detail pane, and find a control that only renders under
                  the cutover flag and only in two of `can_pledge_more`'s three cases. This is the
                  plain way back: a link to the nomination's own pledge entry via `#pledge`, which
                  works with the flag off, on a page that already knows the pledge's state better than
                  this dashboard does.
                */}
                <div className="mt-3 flex justify-end border-t border-gray-200/70 pt-3 dark:border-white/10">
                  <Link
                    href={pledgeEntryHref(pledge)}
                    data-pledge-action="pledge-more-link"
                    className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 transition-colors hover:text-violet-500 dark:text-violet-400"
                  >
                    {PLEDGE_ACTION_LABELS.pledgeMore}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card className="border border-gray-200/70 bg-white/90 shadow-sm dark:border-white/10 dark:bg-[#0e0b16]">
          <CardHeader>
            <CardTitle className="text-lg font-semibold">Pledge detail</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {selectedPledge ? (
              <>
                {/* Speaker → Podcast visual in detail header */}
                <div className="flex items-center gap-3">
                  <GoldRingAvatar name={selectedPledge.guest_name} imageUrl={selectedPledge.guest_image_url} size="md" />
                  <BlinkerArrow size="sm" />
                  <div className="flex-shrink-0 rounded-lg p-[1.5px]" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
                    <div className="rounded-[6px] bg-white p-[2px] dark:bg-[#0e0b16]">
                      {selectedPledge.podcast_image_url ? (
                        <Image src={selectedPledge.podcast_image_url} alt={selectedPledge.podcast_name} width={36} height={36} sizes="36px" className="h-9 w-9 rounded-[4px] object-cover" />
                      ) : (
                        <div className="flex h-9 w-9 items-center justify-center rounded-[4px] bg-gray-800 text-xs font-bold text-gray-400">
                          {selectedPledge.podcast_name.charAt(0)}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                      {selectedPledge.guest_name}
                    </div>
                    <div className="truncate text-xs text-gray-500 dark:text-gray-400">
                      {selectedPledge.podcast_name}
                    </div>
                  </div>
                </div>
                {/*
                  THE BENEFICIARY LEADS THE DETAIL PANE TOO, in the same green ring the card uses, so
                  the destination is one recognisable object across both surfaces rather than a
                  right-aligned line of text in a table.
                */}
                <div className="flex items-center gap-3">
                  <GreenRingAvatar
                    name={selectedPledge.recipient_organization_name ?? "Beneficiary"}
                    imageUrl={beneficiaryLogoUrl(selectedPledge)}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-xs text-gray-500 dark:text-gray-400">Beneficiary</div>
                    <div className="truncate text-sm font-medium text-gray-900 dark:text-white">
                      {beneficiaryLabel(selectedPledge)}
                    </div>
                  </div>
                </div>
                {/* Flat gold wash, not a gradient: the diagonal fade read as soft
                    against the rest of the app's hairline cards (Ankit's sharpen
                    ask). A tint plus a hairline says "money panel" without slop. */}
                <div className="rounded-xl border border-[#FFCC5F]/25 bg-[#FFCC5F]/[0.06] p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-sm text-gray-500 dark:text-gray-400">Total backing</div>
                      <div className="mt-1 text-3xl font-black text-dld-goldInk">
                        {formatCents(selectedPledge.total_amount_cents)}
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      data-pledge-tag={resolvePledgeStatusTag(selectedPledge).key}
                      className={resolvePledgeStatusTag(selectedPledge).className}
                    >
                      {resolvePledgeStatusTag(selectedPledge).label}
                    </Badge>
                  </div>
                  {/*
                    The terms say a backer authorizes TWO named amounts (the
                    earmark and the fee), so both are named here.
                    `PledgeContract.earmark_cents` is non-optional and the mapper
                    fills a legacy row with total - fee, so what renders for a row
                    predating the column is DERIVED. That is honest: the earmark is
                    total minus fee by definition (D3) and the DB CHECK enforces
                    exactly that identity for every real row.
                    A previous version of this comment claimed the surface never
                    derives, guarded by a `typeof === "number"` test that could not
                    be false. The guard is gone rather than left as decoration. What
                    a dispute reads is the consent artifact, which names its own
                    figures; this row is a display of them.
                  */}
                  <div className="mt-4 space-y-2 text-sm">
                    {hasSendNowPortion(selectedPledge) && (
                      <div className="flex justify-between gap-4">
                        <span className="text-gray-500 dark:text-gray-400">Send now</span>
                        <span className="font-medium text-gray-900 dark:text-white">{formatCents(selectedPledge.send_now_amount_cents)}</span>
                      </div>
                    )}
                    <div className="flex justify-between gap-4">
                      <span className="text-gray-500 dark:text-gray-400">Charged if published</span>
                      <span className="font-medium text-gray-900 dark:text-white">{formatCents(selectedPledge.send_later_amount_cents)}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-gray-500 dark:text-gray-400">Recipient organization</span>
                      <span className="text-right font-medium text-gray-900 dark:text-white">
                        {beneficiaryLabel(selectedPledge)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-gray-500 dark:text-gray-400">Earmarked for the beneficiary</span>
                      <span className="font-medium text-gray-900 dark:text-white" data-testid="detail-earmark">
                        {formatCents(selectedPledge.earmark_cents)}
                      </span>
                    </div>
                    {/*
                      THE FEE HAS ONE NAME AND ONE EXPLANATION (P5-R11). It read "dLogos fee" here
                      while `HOW_PLEDGING_WORKS[3]`, which is what the fan read at pledge time, calls
                      it the "dLogos platform fee" -- two names for one figure on the two surfaces
                      most likely to be read together. The tooltip is uncontrolled Radix, the pattern
                      `NominationMoneyBadges` already uses, so hover AND keyboard focus open it.
                    */}
                    <div className="flex justify-between gap-4">
                      <span className="flex items-center gap-1 text-gray-500 dark:text-gray-400">
                        {PLEDGE_DASHBOARD_COPY.feeLabel()}
                        <Tooltip delayDuration={150}>
                          <TooltipTrigger asChild>
                            <span
                              tabIndex={0}
                              data-testid="fee-tooltip-trigger"
                              aria-label={PLEDGE_DASHBOARD_COPY.feeTooltip()}
                              className="inline-flex cursor-help items-center text-gray-400 dark:text-gray-500"
                            >
                              <HelpCircle className="h-3.5 w-3.5" />
                            </span>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-xs text-xs">
                            {PLEDGE_DASHBOARD_COPY.feeTooltip()}
                          </TooltipContent>
                        </Tooltip>
                      </span>
                      <span className="font-medium text-gray-900 dark:text-white">{formatCents(selectedPledge.fee_cents)}</span>
                    </div>
                    {/*
                      P5-R7. The row's date, or a statement that there is not one. "Expires on
                      Nov 9" beside the amounts a fan authorized is exactly the kind of fact that
                      gets quoted back in a dispute, so it may only ever be the column's own value.
                    */}
                    <div className="flex justify-between gap-4">
                      <span className="text-gray-500 dark:text-gray-400">Expires on</span>
                      <span
                        className="font-medium text-gray-900 dark:text-white"
                        data-testid="detail-expires-on"
                      >
                        {formatPledgeExpiry(selectedPledge.expires_at) ??
                          PLEDGE_DASHBOARD_COPY.expiryNotAssigned()}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {/*
                    P5-R4. This opened `ENGAGE_INTENTS.START_CAMPAIGN`, whose two destinations both lack
                    a pledge step, so the button was a dead end. It opens the takeover through the seam
                    now, and it is GATED ON THE CUTOVER FLAG: with the flag off the seam refuses a
                    pledge intent rather than falling through, so rendering a control here would offer
                    a door that answers with a toast. `pledgeMoreOffer` decides whether there is
                    anything to offer at all.
                  */}
                  {takeoverAvailable && pledgeMoreOffer(selectedPledge).control !== "none" && (
                    <Button
                      size="sm"
                      variant="default"
                      data-testid="pledge-more"
                      data-pledge-action="pledge-more"
                      onClick={() => openPledgeTakeover(selectedPledge)}
                    >
                      {
                        (
                          pledgeMoreOffer(selectedPledge) as Extract<
                            PledgeMoreOffer,
                            { label: string }
                          >
                        ).label
                      }
                    </Button>
                  )}
                  {/*
                    D6, and the endpoint has not changed. `cancelLaterChargeForUser`
                    sets conditional_status to canceled (and status too, when the row
                    is still pending). Under conditional-only every pledge is 0 now /
                    100 later, so the conditional portion IS the whole pledge and
                    cancelling it revokes the whole thing: there is no captured
                    send-now half left behind. The old label described the mechanism
                    at the wrong altitude and contradicted /terms 6.4, /privacy 5.3
                    and the consent text, all of which promise revoking the WHOLE
                    pledge from this page.
                    A row that genuinely carries a send-now portion is legacy, and
                    for those the honest label is still the narrow one.
                  */}
                  {/*
                    P5-R8. This read `conditional_status !== "active"`, which is a second copy of the
                    server's own rule: `getAllowedActions` computes `can_cancel_later` as
                    `status === "confirmed" && conditional_status === "active"`, and it carries a
                    comment explaining that both halves matter because the revoke transition is only
                    defined from a confirmed row. The client's copy checked one of the two, so a
                    non-confirmed row with an active conditional status offered a button the route
                    would refuse. Reading the flag makes them the same rule rather than two rules that
                    happen to agree.
                  */}
                  {/*
                    P5-R11. THE CLICK OPENS A CONFIRMATION, IT DOES NOT REVOKE. This fired the write
                    directly: one click, no statement of what it does, and no way back -- on the one
                    control here that ends a pledge. The dialog states the consequence in the two
                    terms a backer cares about (the pledge is canceled, the card is never charged) and
                    puts the destructive variant on the confirm.
                  */}
                  <Button
                    size="sm"
                    variant="outline"
                    data-pledge-action="revoke"
                    disabled={!selectedActions.can_cancel_later}
                    onClick={() => setRevokeOpen(true)}
                  >
                    {hasSendNowPortion(selectedPledge)
                      ? PLEDGE_ACTION_LABELS.cancelLaterCharge
                      : PLEDGE_ACTION_LABELS.revokePledge}
                  </Button>
                </div>
                {/*
                  P5-R3's rule, stated rather than implied, and ONLY WHERE IT IS TRUE. It is omitted for
                  a slot-occupying pledge whose revoke button is disabled, because "revoke this pledge
                  and start a new one" beside a control the same screen refuses is an instruction a fan
                  cannot follow. See `pledgeMoreOffer`.
                */}
                {pledgeMoreOffer(selectedPledge).explanation && (
                  <p
                    className="text-xs text-gray-500 dark:text-gray-400"
                    data-testid="pledge-more-rule"
                  >
                    {pledgeMoreOffer(selectedPledge).explanation}
                  </p>
                )}
                <div className="flex items-center gap-3 text-xs">
                  {/*
                    "RECEIPT" IS RESERVED FOR MONEY THAT MOVED (P5-R11). Under conditional-only the
                    overwhelming majority of pledges on this page have never been charged, and
                    labelling their record a receipt tells a backer their card was billed. An
                    uncharged pledge has a CONFIRMATION of what was authorized; the word changes the
                    moment the charge does, which is the same event that makes the artifact a
                    donation record.
                  */}
                  <button
                    type="button"
                    data-pledge-action={isChargedPledge(selectedPledge) ? "receipt" : "confirmation"}
                    onClick={() => setReceiptOpen(true)}
                    className="inline-flex items-center gap-1 text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {isChargedPledge(selectedPledge)
                      ? PLEDGE_ACTION_LABELS.receipt
                      : PLEDGE_ACTION_LABELS.confirmation}
                  </button>
                  <Link
                    href={nominationHref(selectedPledge)}
                    className="inline-flex items-center gap-1 text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                  >
                    View campaign
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>

                {selectedPledge.release_verified_at ? (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/8 p-4 text-sm text-emerald-600 dark:text-emerald-300">
                    Release verified on {formatDate(selectedPledge.release_verified_at)}.
                    {selectedPledge.episode_url && (
                      <>
                        {" "}
                        <Link href={selectedPledge.episode_url} className="underline">
                          View episode
                        </Link>
                        .
                      </>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-violet-500/20 bg-violet-500/8 p-4 text-sm text-violet-600 dark:text-violet-300">
                    {/*
                      The deadline clause is dropped when the window is unassigned (P5-R7) rather
                      than filled with a placeholder. What stays true either way is the mechanism:
                      the charge follows the episode, never the other way round.
                    */}
                    {(() => {
                      const byLabel = formatPledgeExpiry(selectedPledge.expires_at);
                      return byLabel
                        ? PLEDGE_DASHBOARD_COPY.releasePendingWithDate(byLabel)
                        : PLEDGE_DASHBOARD_COPY.releasePendingNoDate();
                    })()}
                  </div>
                )}

                {/*
                  THE CONFIRM SURFACE THE RENEWAL REMINDER LINKS TO (§7). The reminder's action
                  button points at `/pledges`, so this control has to exist here or the email is a
                  promise pointing at nothing. It renders its own explanation for every state a fan
                  can arrive in and nothing at all for a pledge the question does not apply to.

                  IT ALSO OWNS THE DECLINED-CHARGE STATE NOW (P5-R8). A separate rose box used to sit
                  below it saying "the later charge needs attention" with its own link to
                  `/complete`, so a failed pledge was described by two panels that had to be read
                  together — and the panel above it was offering a renewal the route refuses for
                  exactly that pair. One `charge_failed` state answers it, with both cures gated on
                  the server's flags.
                */}
                <PledgeRenewalPanel pledge={selectedPledge} onDone={() => void mutate()} />

                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
                    <ShieldCheck className="h-4 w-4 text-violet-500" />
                    Timeline
                  </div>
                  <div className="space-y-3">
                    {events.map((event) => (
                      <div key={event.id} className="rounded-xl border border-gray-200/70 bg-gray-50 px-3 py-3 dark:border-white/10 dark:bg-white/[0.03]">
                        {/*
                          R8. The stored description is rendered through the map rather than raw:
                          the pre-P4 expiry sweeper wrote an em dash into this column and the table
                          is append-only, so history is fixed at render time while Track A's
                          rewrite stops anything writing it again.
                        */}
                        <div className="text-sm font-medium text-gray-900 dark:text-white">
                          {renderPledgeEventDescription(event.description)}
                        </div>
                        <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">{formatDate(event.created_at)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-white/10 dark:text-gray-400">
                Select a pledge to see what you authorized, where it stands, and its timeline.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={receiptOpen} onOpenChange={setReceiptOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {selectedPledge && isChargedPledge(selectedPledge)
                ? PLEDGE_DASHBOARD_COPY.receiptTitle()
                : PLEDGE_DASHBOARD_COPY.confirmationTitle()}
            </DialogTitle>
            {/*
              Radix warns when a DialogContent has no description, and this dialog
              had none: it opened with a two-word title and no statement
              of what it contains. Announced to a screen reader that is the whole
              context for a money artifact.
            */}
            <DialogDescription>
              {selectedPledge && isChargedPledge(selectedPledge)
                ? PLEDGE_DASHBOARD_COPY.receiptBlurb()
                : PLEDGE_DASHBOARD_COPY.confirmationBlurb()}
            </DialogDescription>
          </DialogHeader>
          {selectedPledge && (
            <div className="space-y-4 text-sm">
              {/*
                WHAT MAKES IT A CONFIRMATION RATHER THAN A LIST OF FIGURES: the pairing it backs, the
                tag it is in, when it was authorized, and the date the authorization runs to. Those
                four facts are what a backer is checking when they open this, and the expiry was
                previously only visible in the detail pane behind it.
              */}
              <div className="rounded-xl border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="font-semibold text-gray-900 dark:text-white">
                    {selectedPledge.guest_name} on {selectedPledge.podcast_name}
                  </div>
                  <Badge
                    variant="outline"
                    data-pledge-tag={resolvePledgeStatusTag(selectedPledge).key}
                    className={`flex-shrink-0 ${resolvePledgeStatusTag(selectedPledge).className}`}
                  >
                    {resolvePledgeStatusTag(selectedPledge).label}
                  </Badge>
                </div>
                <div className="mt-1 text-gray-500 dark:text-gray-400">
                  Pledged {formatDate(selectedPledge.created_at)}
                </div>
                <div className="text-gray-500 dark:text-gray-400" data-testid="confirmation-expires-on">
                  Expires on{" "}
                  {formatPledgeExpiry(selectedPledge.expires_at) ??
                    PLEDGE_DASHBOARD_COPY.expiryNotAssigned()}
                </div>
              </div>
              <div className="space-y-2">
                {hasSendNowPortion(selectedPledge) && (
                  <div className="flex justify-between">
                    <span>Send now</span>
                    <span>{formatCents(selectedPledge.send_now_amount_cents)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Charged if published</span>
                  <span>{formatCents(selectedPledge.send_later_amount_cents)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Earmarked for the beneficiary</span>
                  <span data-testid="receipt-earmark">{formatCents(selectedPledge.earmark_cents)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="flex items-center gap-1">
                    {PLEDGE_DASHBOARD_COPY.feeLabel()}
                    <Tooltip delayDuration={150}>
                      <TooltipTrigger asChild>
                        <span
                          tabIndex={0}
                          data-testid="confirmation-fee-tooltip-trigger"
                          aria-label={PLEDGE_DASHBOARD_COPY.feeTooltip()}
                          className="inline-flex cursor-help items-center text-gray-400 dark:text-gray-500"
                        >
                          <HelpCircle className="h-3.5 w-3.5" />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-xs text-xs">
                        {PLEDGE_DASHBOARD_COPY.feeTooltip()}
                      </TooltipContent>
                    </Tooltip>
                  </span>
                  <span>{formatCents(selectedPledge.fee_cents)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Recipient organization</span>
                  <span>{beneficiaryLabel(selectedPledge)}</span>
                </div>
              </div>
              {transactions.length > 0 && (
                <div className="space-y-2 border-t pt-3">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Transactions</div>
                  {transactions.map((transaction) => (
                    <div key={transaction.id} className="flex justify-between text-xs">
                      <span>{transaction.transaction_type}</span>
                      <span>{formatCents(transaction.amount_cents)}</span>
                    </div>
                  ))}
                </div>
              )}
              {/*
                D10: the receipt is readable here even when no email ever reaches
                the fan, so this list carries the failed and suppressed rows too.
                It sits inside the receipt dialog because that is where the fan
                already comes to ask "what do you have on record for me".
              */}
              <PledgeCommunicationsList
                communications={communications.communications}
                isLoading={communications.isLoading}
                hasLoaded={communications.hasLoaded}
                error={communications.error}
              />
              <div className="rounded-xl border border-violet-500/20 bg-violet-500/8 p-3 text-xs text-violet-600 dark:text-violet-300">
                Payments are processed by Stripe. The later amount is charged only after dLogos verifies the episode release.
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/*
        THE REVOKE CONFIRMATION (P5-R11).

        It states the two things a backer is deciding about -- the pledge is canceled, and the card is
        never charged -- rather than asking "are you sure" about a word. The confirm carries the
        destructive variant and the dismiss is named for what it does ("Keep this pledge"), so neither
        button is the ambiguous "Cancel" beside a cancelling action.

        The write, its toasts and its error handling moved here UNCHANGED from the button: the
        endpoint, the whole-pledge-versus-legacy-portion wording and the surfaced failure are all as
        they were, and what is new is only that a fan is asked first.
      */}
      <Dialog open={revokeOpen} onOpenChange={(next) => !revoking && setRevokeOpen(next)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{PLEDGE_DASHBOARD_COPY.revokeConfirmTitle()}</DialogTitle>
            <DialogDescription>{PLEDGE_DASHBOARD_COPY.revokeConfirmBody()}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={revoking}
              onClick={() => setRevokeOpen(false)}
            >
              {PLEDGE_ACTION_LABELS.keepPledge}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              data-pledge-action="revoke-confirm"
              disabled={revoking || !selectedPledge}
              onClick={async () => {
                if (!selectedPledge) return;
                const whole = !hasSendNowPortion(selectedPledge);
                setRevoking(true);
                try {
                  await cancelLaterCharge(selectedPledge.id);
                  sonnerToast.success(
                    whole ? "Pledge revoked. Nothing was charged." : "Later charge canceled"
                  );
                  setRevokeOpen(false);
                } catch (error) {
                  sonnerToast.error(
                    error instanceof Error
                      ? error.message
                      : whole
                        ? "We could not revoke your pledge. Please try again."
                        : "Failed to cancel later charge"
                  );
                } finally {
                  setRevoking(false);
                }
              }}
            >
              {selectedPledge && hasSendNowPortion(selectedPledge)
                ? PLEDGE_ACTION_LABELS.cancelLaterCharge
                : PLEDGE_ACTION_LABELS.revokePledge}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {engage.modal}
    </div>
    </TooltipProvider>
  );
}
