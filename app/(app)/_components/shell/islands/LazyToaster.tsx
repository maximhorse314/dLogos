"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";

/**
 * The shadcn `Toaster` (`components/ui/toaster`), code-split. Mount it once
 * something that toasts through `components/ui/use-toast` has opened (search,
 * feedback, the sign-in dialog, a page dialog ported from the Pages route):
 * that store keeps toasts in module memory, so a toast fired a moment before
 * this chunk lands still shows when it mounts.
 *
 * Several hosts may ask for it (the shell's bars, a page's `ActionHost`); only
 * the first mounted one renders, so a toast never shows twice.
 */
const Toaster = dynamic(() => import("@/components/ui/toaster").then((m) => m.Toaster), {
  ssr: false,
  loading: () => null,
});

let owner: object | null = null;

/**
 * One host's claim on the toaster, read as an external store: subscribing (on mount) claims it
 * when nobody holds it, unsubscribing (on unmount) gives it back. It is never handed over to a
 * host already mounted.
 */
function toasterClaim() {
  const me = {};
  return {
    subscribe() {
      if (owner) return () => {};
      owner = me;
      return () => {
        if (owner === me) owner = null;
      };
    },
    isMine: () => owner === me,
  };
}

const notMineOnServer = () => false;

export function LazyToaster() {
  const [claim] = useState(toasterClaim);
  const mine = useSyncExternalStore(claim.subscribe, claim.isMine, notMineOnServer);
  return mine ? <Toaster /> : null;
}
