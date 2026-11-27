"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PLEDGE_ACTION_LABELS, PLEDGE_DASHBOARD_COPY } from "@/lib/pledges/pledgeSurfaceCopy";

/** The revoke confirmation (P5-R11), mounted when the fan asks. The write and its toasts are the dashboard's. */
export function RevokeDialog({
  open,
  busy,
  sendNow,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  /** A legacy pledge with a send-now portion cancels only its later charge. */
  sendNow: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const label = sendNow ? PLEDGE_ACTION_LABELS.cancelLaterCharge : PLEDGE_ACTION_LABELS.revokePledge;
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{PLEDGE_DASHBOARD_COPY.revokeConfirmTitle()}</DialogTitle>
          <DialogDescription>{PLEDGE_DASHBOARD_COPY.revokeConfirmBody()}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => onOpenChange(false)}>
            {PLEDGE_ACTION_LABELS.keepPledge}
          </Button>
          <Button variant="destructive" size="sm" data-pledge-action="revoke-confirm" disabled={busy} onClick={onConfirm}>
            {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
