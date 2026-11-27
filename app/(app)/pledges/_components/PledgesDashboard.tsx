"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { ExternalLink, FileText, HelpCircle, ShieldCheck } from "lucide-react";
import { toast as sonnerToast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuthState } from "@/hooks/useAuthState";
import type { PledgeContract, VerifiedOrganization } from "@/interfaces/pledge";
import { formatCents, formatDate } from "@/lib/pledging/shared";
import { clearLocalPledge } from "@/lib/pledging/localPledge";
import { PLEDGE_DEEP_LINK_PARAM, readPledgeDeepLinkId } from "@/lib/pledges/deepLink";
import { renderPledgeEventDescription } from "@/lib/pledges/eventDescription";
import { pledgeActions } from "@/lib/pledges/pledgeActions";
import { resolvePledgeOutcome } from "@/lib/pledges/pledgeOutcome";
import { explainPledgeWindowNotice, formatPledgeExpiry, resolvePledgeWindowNotice } from "@/lib/pledges/pledgeWindow";
import { PLEDGE_ACTION_LABELS, PLEDGE_DASHBOARD_COPY } from "@/lib/pledges/pledgeSurfaceCopy";
import { resolvePledgeStatusTag } from "@/lib/pledges/pledgeStatusTag";
import { imageUrlOr } from "@/lib/images/renderable";
import type { PledgeDetail } from "@/services/pledges";
import { GoldRingAvatar } from "@/app/_shared/primitives/avatars";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { loadPledgeDetail, loadPledgesDashboard, revokePledgeAction, type PledgesDashboardData } from "../_lib/actions";
import { useMinuteClock } from "../_lib/clock";
import { nominationHref, pledgeEntryHref, pledgeFlowHref } from "../_lib/links";
import { beneficiaryLabel, getDisbursementSummary, hasSendNowPortion, isChargedPledge, pledgeMoreOffer } from "../_lib/pledgeView";
import { fanAccessToken } from "@/app/_shared/lib/fanAccessToken";
import { GreenRingAvatar } from "./GreenRingAvatar";
import { PledgeRenewalPanel } from "./PledgeRenewalPanel";
import { NO_PLEDGES, NO_SELECTION, PledgesFrame, PledgesNotice, SIGNED_OUT_LIST } from "./PledgesFrame";
import { PledgeDetailPending, PledgeDetailSkeleton, PledgeListPending, PledgeListSkeleton } from "./PledgesSkeleton";

/** Secondary controls: downloaded when the fan asks for them (page playbook §7). */
const loadReceipt = () => import("./dialogs/ReceiptDialog").then((m) => m.ReceiptDialog);
const loadRevoke = () => import("./dialogs/RevokeDialog").then((m) => m.RevokeDialog);
const ReceiptDialog = dynamic(loadReceipt, { ssr: false, loading: () => null });
const RevokeDialog = dynamic(loadRevoke, { ssr: false, loading: () => null });

type Load =
  | { status: "loading" }
  | { status: "signed_out" }
  | { status: "error"; message: string; who?: string }
  | { status: "ready"; data: PledgesDashboardData; who?: string };

/** Podcast artwork in the violet border (the dashboard's inline pattern). */
function PodcastThumb({ name, imageUrl, size }: { name: string; imageUrl?: string | null; size: 28 | 36 }) {
  const box = size === 28 ? "h-7 w-7" : "h-9 w-9";
  const src = imageUrl ? imageUrlOr(imageUrl, "") || null : null;
  return (
    <div className="flex-shrink-0 rounded-lg p-[1.5px]" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
      <div className="rounded-[6px] bg-white p-[2px] dark:bg-[#0e0b16]">
        {src ? (
          <Image src={src} alt={name} width={size} height={size} className={`${box} rounded-[4px] object-cover`} />
        ) : (
          <div className={`flex ${box} items-center justify-center rounded-[4px] bg-gray-800 ${size === 28 ? "text-[10px]" : "text-xs"} font-bold text-gray-400`}>
            {name.charAt(0)}
          </div>
        )}
      </div>
    </div>
  );
}

/** A revocation that landed clears the nomination page's "You pledged" mirror; a 202 (charge in flight) does not. */
function clearMirrorIfRevoked(updated: PledgeContract) {
  const outcome = resolvePledgeOutcome({
    status: updated.status,
    conditionalStatus: updated.conditional_status,
    reaffirmationRequiredAt: updated.reaffirmation_required_at,
  });
  if (outcome.kind === "revoked") clearLocalPledge(updated.podcast_id, updated.nominee_profile_id);
}

/**
 * The backer's pledges (docs/routes/account-pages.md). Everything is read and written through the
 * page's Server Actions (`_lib/actions.ts`) with the fan's Supabase token, which they verify as the
 * pledge routes do. Each card shows its skeleton until its data arrives. Money writes are not
 * optimistic (the server can refuse or defer a revocation); what shows at once is that the
 * request is in flight ("Revoking…", `useOptimistic`), then the server's canonical row.
 *
 * `?pledge=<id>` (the notification / profile deep link) selects that pledge when it is in the list.
 */
export function PledgesDashboard() {
  const deepLinkId = readPledgeDeepLinkId(useSearchParams()?.get(PLEDGE_DEEP_LINK_PARAM) ?? undefined);
  const { userSignedIn, userInfo, isLoaded: authLoaded } = useAuthState();
  const who = userInfo?.email ?? "";
  const [loaded, setLoad] = useState<Load>({ status: "loading" });
  const [reloads, setReloads] = useState(0);
  const [details, setDetails] = useState<Record<string, PledgeDetail>>({});
  const [chosenPledgeId, setChosenPledgeId] = useState<string | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revoking, startRevoke] = useTransition();
  const [inFlight, markInFlight] = useOptimistic<string[], string>([], (ids, id) => [...ids, id]);
  const now = useMinuteClock();

  useEffect(() => {
    if (!authLoaded || !userSignedIn) return undefined;
    let live = true;
    void (async () => {
      // The pledge it opens on comes in the same call (the deep link when it is theirs, else the newest).
      const result = await loadPledgesDashboard(await fanAccessToken(), deepLinkId).catch(() => null);
      if (!live) return;
      if (result?.success && result.data) {
        const opened = result.data.selected;
        if (opened) setDetails((d) => ({ ...d, [opened.pledge.id]: opened }));
        setLoad({ status: "ready", data: result.data, who });
      }
      else if (result?.error === "sign_in") setLoad({ status: "signed_out" });
      else setLoad({ status: "error", message: result?.message ?? "We could not load your pledges. Please try again.", who });
    })();
    return () => {
      live = false;
    };
  }, [authLoaded, userSignedIn, who, reloads, deepLinkId]);

  // Another account's answer (a switch of accounts in this tab) is never shown: its own load is on the way.
  const stale = "who" in loaded && loaded.who !== who;
  const load: Load = !authLoaded ? { status: "loading" } : !userSignedIn ? { status: "signed_out" } : stale ? { status: "loading" } : loaded;
  const data = load.status === "ready" ? load.data : null;
  const pledges = data?.pledges ?? [];

  /*
   * Selection: the fan's click, else the deep-linked pledge when it is in the list (a stale link
   * degrades to the normal dashboard), else the first row.
   */
  const deepLinked = deepLinkId && pledges.some((p) => p.id === deepLinkId) ? deepLinkId : null;
  const selectedPledgeId = chosenPledgeId ?? deepLinked ?? pledges[0]?.id ?? null;
  const detail = selectedPledgeId ? details[selectedPledgeId] : undefined;
  const selectedPledge = detail?.pledge ?? pledges.find((p) => p.id === selectedPledgeId) ?? null;

  // The timeline and transactions of the pledge on screen; the row itself shows from the list at once.
  useEffect(() => {
    if (!selectedPledgeId || details[selectedPledgeId]) return undefined;
    let live = true;
    void (async () => {
      const result = await loadPledgeDetail(await fanAccessToken(), selectedPledgeId).catch(() => null);
      if (live && result?.success && result.data) setDetails((d) => ({ ...d, [selectedPledgeId]: result.data as PledgeDetail }));
    })();
    return () => {
      live = false;
    };
  }, [selectedPledgeId, details]);

  const logos = new Map<string, string>();
  for (const organization of data?.organizations ?? ([] as VerifiedOrganization[])) {
    if (organization.image_url) logos.set(organization.id, organization.image_url);
  }
  /** every.org logos, with NO podcast fallback (g66). */
  const beneficiaryLogoUrl = (pledge: { recipient_organization_id?: string | null }): string | null => {
    const raw = pledge.recipient_organization_id ? logos.get(pledge.recipient_organization_id) : undefined;
    return raw ? imageUrlOr(raw, "") || null : null;
  };
  const slugOf = (pledge: PledgeContract) => (pledge.nominee_profile_id ? (data?.nomineeSlugs[pledge.nominee_profile_id] ?? null) : null);

  /** After a write that changes more than the row (renew, reaffirm, reactivate): the list and this pledge again. */
  const refresh = () => {
    if (selectedPledgeId) setDetails(({ [selectedPledgeId]: _gone, ...rest }) => rest);
    setReloads((n) => n + 1);
  };

  const revoke = () => {
    if (!selectedPledge) return;
    const target = selectedPledge;
    const whole = !hasSendNowPortion(target);
    startRevoke(async () => {
      markInFlight(target.id);
      const result = await revokePledgeAction(await fanAccessToken(), target.id).catch(() => null);
      if (result?.success && result.data) {
        const updated = result.data;
        clearMirrorIfRevoked(updated);
        setLoad((l) => (l.status === "ready" ? { status: "ready", data: { ...l.data, pledges: l.data.pledges.map((p) => (p.id === updated.id ? updated : p)) } } : l));
        // The timeline gains the revocation's event row: read again.
        setDetails(({ [updated.id]: _gone, ...rest }) => rest);
        sonnerToast.success(result.message ?? (whole ? "Pledge revoked. Nothing was charged." : "Later charge canceled"));
        setRevokeOpen(false);
        return;
      }
      sonnerToast.error(result?.message ?? (whole ? "We could not revoke your pledge. Please try again." : "Failed to cancel later charge"));
    });
  };

  // Before the session is known the hint decides (no flash of bones for a signed-out visitor); after, bones mean a read.
  const listBody = !authLoaded ? (
    <PledgeListPending />
  ) : load.status === "loading" ? (
      <PledgeListSkeleton />
    ) : load.status === "signed_out" ? (
      <PledgesNotice testId="pledge-list-empty">{SIGNED_OUT_LIST}</PledgesNotice>
    ) : load.status === "error" ? (
      <PledgesNotice testId="pledge-list-empty">{load.message}</PledgesNotice>
    ) : pledges.length === 0 ? (
      <PledgesNotice testId="pledge-list-empty">{NO_PLEDGES}</PledgesNotice>
    ) : (
      <div className="space-y-4" data-skeleton-target="pledges-list">
        {pledges.map((pledge) => {
          const tag = resolvePledgeStatusTag(pledge);
          const disbursementSummary = getDisbursementSummary(pledge);
          const isSelected = selectedPledgeId === pledge.id;
          const windowNotice = now ? resolvePledgeWindowNotice(pledge, now) : null;
          const expiresAtLabel = formatPledgeExpiry(pledge.expires_at);
          const pending = inFlight.includes(pledge.id);

          return (
            /* A div wrapping a button, not a button: it carries a link too (P5-R11). */
            <div
              key={pledge.id}
              data-pledge-card={pledge.id}
              className={`rounded-xl border p-4 transition ${
                isSelected ? "border-violet-500/40 bg-violet-500/5" : "border-gray-200/70 bg-white hover:border-violet-500/20 dark:border-white/10 dark:bg-white/[0.02]"
              }`}
            >
              <button type="button" onClick={() => setChosenPledgeId(pledge.id)} className="block w-full text-left" aria-pressed={isSelected}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <GoldRingAvatar name={pledge.guest_name} imageUrl={pledge.guest_image_url} size="sm" />
                    <BlinkerArrow size="sm" />
                    <PodcastThumb name={pledge.podcast_name} imageUrl={pledge.podcast_image_url} size={28} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-gray-900 dark:text-white">{pledge.guest_name}</div>
                      <div className="truncate text-xs text-gray-500 dark:text-gray-400">{pledge.podcast_name}</div>
                    </div>
                  </div>
                  <Badge variant="outline" data-pledge-tag={pending ? "revoking" : tag.key} className={`flex-shrink-0 ${tag.className}`}>
                    {pending ? "Revoking…" : tag.label}
                  </Badge>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <GreenRingAvatar name={pledge.recipient_organization_name ?? "Beneficiary"} imageUrl={beneficiaryLogoUrl(pledge)} size="sm" />
                  <span className="min-w-0 truncate text-xs text-gray-500 dark:text-gray-400">{beneficiaryLabel(pledge)}</span>
                </div>
                {disbursementSummary && <div className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">{disbursementSummary}</div>}

                <div className="mt-3 flex items-baseline gap-4 text-sm">
                  <span className="text-lg font-bold text-gray-900 dark:text-white">{formatCents(pledge.total_amount_cents)}</span>
                  <span className="text-xs text-gray-400 dark:text-gray-500">
                    {hasSendNowPortion(pledge)
                      ? `${formatCents(pledge.send_now_amount_cents)} now · ${formatCents(pledge.send_later_amount_cents)} later`
                      : "charged only if the episode is published"}
                  </span>
                  {expiresAtLabel && <span className="ml-auto text-xs text-gray-400 dark:text-gray-500">exp {expiresAtLabel}</span>}
                </div>

                {/* F13: `waiting` is a muted sub-line; the band is for the three states that need attention. */}
                {windowNotice && windowNotice.kind === "waiting" && (
                  <div data-pledge-window-notice="waiting" data-testid="pledge-list-window-notice-waiting" className="mt-2 text-xs text-gray-500 dark:text-gray-400">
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
                          : "border-slate-500/20 bg-slate-500/[0.06] text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {explainPledgeWindowNotice(windowNotice)}
                  </div>
                )}
              </button>

              {/* "Pledge more", on every card (P5-R11): the nomination's own pledge entry. */}
              <div className="mt-3 flex justify-end border-t border-gray-200/70 pt-3 dark:border-white/10">
                <SiteLink
                  href={pledgeEntryHref(pledge, slugOf(pledge))}
                  data-pledge-action="pledge-more-link"
                  className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 transition-colors hover:text-violet-500 dark:text-violet-400"
                >
                  {PLEDGE_ACTION_LABELS.pledgeMore}
                  <ExternalLink className="h-3.5 w-3.5" />
                </SiteLink>
              </div>
            </div>
          );
        })}
      </div>
    );

  const detailBody = !authLoaded ? (
    <PledgeDetailPending />
  ) : load.status === "loading" ? (
    <PledgeDetailSkeleton />
  ) : selectedPledge ? detailContent(selectedPledge) : <PledgesNotice>{NO_SELECTION}</PledgesNotice>;

  function detailContent(pledge: PledgeContract) {
    const actions = pledgeActions(pledge);
    const offer = pledgeMoreOffer(pledge);
    const flowHref = pledgeFlowHref(pledge, slugOf(pledge)) ?? null;
    const tag = resolvePledgeStatusTag(pledge);
    const charged = isChargedPledge(pledge);
    return (
      <div className="space-y-5" data-skeleton-target="pledges-detail">
        <div className="flex items-center gap-3">
          <GoldRingAvatar name={pledge.guest_name} imageUrl={pledge.guest_image_url} size="md" />
          <BlinkerArrow size="sm" />
          <PodcastThumb name={pledge.podcast_name} imageUrl={pledge.podcast_image_url} size={36} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-gray-900 dark:text-white">{pledge.guest_name}</div>
            <div className="truncate text-xs text-gray-500 dark:text-gray-400">{pledge.podcast_name}</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <GreenRingAvatar name={pledge.recipient_organization_name ?? "Beneficiary"} imageUrl={beneficiaryLogoUrl(pledge)} size="sm" />
          <div className="min-w-0">
            <div className="text-xs text-gray-500 dark:text-gray-400">Beneficiary</div>
            <div className="truncate text-sm font-medium text-gray-900 dark:text-white">{beneficiaryLabel(pledge)}</div>
          </div>
        </div>
        <div className="rounded-xl border border-[#FFCC5F]/25 bg-[#FFCC5F]/[0.06] p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-sm text-gray-500 dark:text-gray-400">Total backing</div>
              <div className="mt-1 text-3xl font-black text-dld-goldInk">{formatCents(pledge.total_amount_cents)}</div>
            </div>
            <Badge variant="outline" data-pledge-tag={tag.key} className={tag.className}>
              {tag.label}
            </Badge>
          </div>
          <div className="mt-4 space-y-2 text-sm">
            {hasSendNowPortion(pledge) && (
              <div className="flex justify-between gap-4">
                <span className="text-gray-500 dark:text-gray-400">Send now</span>
                <span className="font-medium text-gray-900 dark:text-white">{formatCents(pledge.send_now_amount_cents)}</span>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <span className="text-gray-500 dark:text-gray-400">Charged if published</span>
              <span className="font-medium text-gray-900 dark:text-white">{formatCents(pledge.send_later_amount_cents)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-gray-500 dark:text-gray-400">Recipient organization</span>
              <span className="text-right font-medium text-gray-900 dark:text-white">{beneficiaryLabel(pledge)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-gray-500 dark:text-gray-400">Earmarked for the beneficiary</span>
              <span className="font-medium text-gray-900 dark:text-white" data-testid="detail-earmark">
                {formatCents(pledge.earmark_cents)}
              </span>
            </div>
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
              <span className="font-medium text-gray-900 dark:text-white">{formatCents(pledge.fee_cents)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-gray-500 dark:text-gray-400">Expires on</span>
              <span className="font-medium text-gray-900 dark:text-white" data-testid="detail-expires-on">
                {formatPledgeExpiry(pledge.expires_at) ?? PLEDGE_DASHBOARD_COPY.expiryNotAssigned()}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {/* P5-R4: the pledge takeover for this pair — the App Router flow's pledge step. */}
          {offer.control !== "none" && (
            <Button size="sm" variant="default" data-testid="pledge-more" data-pledge-action="pledge-more" asChild>
              <SiteLink href={flowHref ?? pledgeEntryHref(pledge, slugOf(pledge))}>{offer.label}</SiteLink>
            </Button>
          )}
          {/* D6 / P5-R8 / P5-R11: gated on the server's flag, and it asks first. */}
          <Button
            size="sm"
            variant="outline"
            data-pledge-action="revoke"
            disabled={!actions.can_cancel_later || inFlight.includes(pledge.id)}
            onPointerEnter={() => void loadRevoke()}
            onFocus={() => void loadRevoke()}
            onClick={() => setRevokeOpen(true)}
          >
            {hasSendNowPortion(pledge) ? PLEDGE_ACTION_LABELS.cancelLaterCharge : PLEDGE_ACTION_LABELS.revokePledge}
          </Button>
        </div>
        {offer.explanation && (
          <p className="text-xs text-gray-500 dark:text-gray-400" data-testid="pledge-more-rule">
            {offer.explanation}
          </p>
        )}
        <div className="flex items-center gap-3 text-xs">
          {/* "Receipt" is reserved for money that moved (P5-R11). */}
          <button
            type="button"
            data-pledge-action={charged ? "receipt" : "confirmation"}
            onPointerEnter={() => void loadReceipt()}
            onFocus={() => void loadReceipt()}
            onClick={() => setReceiptOpen(true)}
            className="inline-flex items-center gap-1 text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
          >
            <FileText className="h-3.5 w-3.5" />
            {charged ? PLEDGE_ACTION_LABELS.receipt : PLEDGE_ACTION_LABELS.confirmation}
          </button>
          <SiteLink
            href={nominationHref(pledge, slugOf(pledge))}
            className="inline-flex items-center gap-1 text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
          >
            View campaign
            <ExternalLink className="h-3.5 w-3.5" />
          </SiteLink>
        </div>

        {pledge.release_verified_at ? (
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/8 p-4 text-sm text-emerald-600 dark:text-emerald-300">
            Release verified on {formatDate(pledge.release_verified_at)}.
            {pledge.episode_url && (
              <>
                {" "}
                <SiteLink href={pledge.episode_url} className="underline">
                  View episode
                </SiteLink>
                .
              </>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-violet-500/20 bg-violet-500/8 p-4 text-sm text-violet-600 dark:text-violet-300">
            {formatPledgeExpiry(pledge.expires_at)
              ? PLEDGE_DASHBOARD_COPY.releasePendingWithDate(formatPledgeExpiry(pledge.expires_at) as string)
              : PLEDGE_DASHBOARD_COPY.releasePendingNoDate()}
          </div>
        )}

        {/* The confirm surface the renewal reminder links to; also owns the declined-charge state. */}
        {now && <PledgeRenewalPanel pledge={pledge} now={now} onDone={refresh} />}

        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-violet-500" />
            Timeline
          </div>
          <div className="space-y-3">
            {(detail?.events ?? []).map((event) => (
              <div key={event.id} className="rounded-xl border border-gray-200/70 bg-gray-50 px-3 py-3 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="text-sm font-medium text-gray-900 dark:text-white">{renderPledgeEventDescription(event.description)}</div>
                <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">{formatDate(event.created_at)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={150}>
      <PledgesFrame list={listBody} detail={detailBody} />
      {receiptOpen && selectedPledge && (
        <ReceiptDialog pledge={selectedPledge} transactions={detail?.transactions ?? []} open={receiptOpen} onOpenChange={setReceiptOpen} />
      )}
      {revokeOpen && selectedPledge && (
        <RevokeDialog open={revokeOpen} busy={revoking} sendNow={hasSendNowPortion(selectedPledge)} onOpenChange={setRevokeOpen} onConfirm={revoke} />
      )}
    </TooltipProvider>
  );
}
