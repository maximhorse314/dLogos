"use client";

import { useEffect, useState } from "react";
import { HelpCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { PledgeContract, PledgeTransaction } from "@/interfaces/pledge";
import type { PledgeCommunicationSummary } from "@/services/pledges";
import { formatCents, formatDate } from "@/lib/pledging/shared";
import { formatPledgeExpiry } from "@/lib/pledges/pledgeWindow";
import { PLEDGE_DASHBOARD_COPY } from "@/lib/pledges/pledgeSurfaceCopy";
import { resolvePledgeStatusTag } from "@/lib/pledges/pledgeStatusTag";
import { loadPledgeCommunications } from "../../_lib/actions";
import { beneficiaryLabel, hasSendNowPortion, isChargedPledge } from "../../_lib/pledgeView";
import { fanAccessToken } from "@/app/_shared/lib/fanAccessToken";
import { PledgeCommunicationsList } from "../PledgeCommunicationsList";

type Receipts = { pledgeId: string; communications: PledgeCommunicationSummary[]; error: Error | null };

/**
 * The receipt (money moved) or the confirmation (what was authorized) of one pledge, mounted when
 * the fan opens it. Its receipt list (D10) is read as it opens: one request when a fan asks, not
 * one per pledge.
 */
export function ReceiptDialog({
  pledge,
  transactions,
  open,
  onOpenChange,
}: {
  pledge: PledgeContract;
  transactions: PledgeTransaction[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [receipts, setReceipts] = useState<Receipts | null>(null);
  const charged = isChargedPledge(pledge);
  const tag = resolvePledgeStatusTag(pledge);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    void (async () => {
      const result = await loadPledgeCommunications(await fanAccessToken(), pledge.id).catch(() => null);
      if (!live) return;
      setReceipts({
        pledgeId: pledge.id,
        communications: result?.success ? (result.data?.communications ?? []) : [],
        error: result?.success ? null : new Error(result?.message ?? "We could not load your receipts. Please try again."),
      });
    })();
    return () => {
      live = false;
    };
  }, [open, pledge.id]);

  const current = receipts?.pledgeId === pledge.id ? receipts : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{charged ? PLEDGE_DASHBOARD_COPY.receiptTitle() : PLEDGE_DASHBOARD_COPY.confirmationTitle()}</DialogTitle>
          <DialogDescription>{charged ? PLEDGE_DASHBOARD_COPY.receiptBlurb() : PLEDGE_DASHBOARD_COPY.confirmationBlurb()}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <div className="rounded-xl border p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="font-semibold text-gray-900 dark:text-white">
                {pledge.guest_name} on {pledge.podcast_name}
              </div>
              <Badge variant="outline" data-pledge-tag={tag.key} className={`flex-shrink-0 ${tag.className}`}>
                {tag.label}
              </Badge>
            </div>
            <div className="mt-1 text-gray-500 dark:text-gray-400">Pledged {formatDate(pledge.created_at)}</div>
            <div className="text-gray-500 dark:text-gray-400" data-testid="confirmation-expires-on">
              Expires on {formatPledgeExpiry(pledge.expires_at) ?? PLEDGE_DASHBOARD_COPY.expiryNotAssigned()}
            </div>
          </div>
          <div className="space-y-2">
            {hasSendNowPortion(pledge) && (
              <div className="flex justify-between">
                <span>Send now</span>
                <span>{formatCents(pledge.send_now_amount_cents)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Charged if published</span>
              <span>{formatCents(pledge.send_later_amount_cents)}</span>
            </div>
            <div className="flex justify-between">
              <span>Earmarked for the beneficiary</span>
              <span data-testid="receipt-earmark">{formatCents(pledge.earmark_cents)}</span>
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
              <span>{formatCents(pledge.fee_cents)}</span>
            </div>
            <div className="flex justify-between">
              <span>Recipient organization</span>
              <span>{beneficiaryLabel(pledge)}</span>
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
          {/* D10: the receipt list carries failed and suppressed rows too. */}
          <PledgeCommunicationsList
            communications={current?.communications ?? []}
            isLoading={open && !current}
            hasLoaded={Boolean(current && !current.error)}
            error={current?.error ?? null}
          />
          <div className="rounded-xl border border-violet-500/20 bg-violet-500/8 p-3 text-xs text-violet-600 dark:text-violet-300">
            Payments are processed by Stripe. The later amount is charged only after dLogos verifies the episode release.
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
