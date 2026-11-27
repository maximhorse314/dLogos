"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";

const noopSubscribe = () => () => undefined;

/**
 * `pages/pledges.tsx`'s client gate, unchanged in effect: pledging is not
 * launched, so where the pledging UI is off for this host the route sends the
 * visitor home and renders nothing meanwhile. The ONE resolver decides
 * (`usePledgingUiEnabled`: host allowlist, else the `pledging-v1` flag), which
 * is why this cannot be a server redirect — the flag is PostHog's, read in the
 * browser. The App Router providers seed the Host header, so an allowlisted host
 * (testnet, previews, localhost) renders the dashboard in the first HTML.
 *
 * `mounted` separates "off here" from "not read yet", as the Pages route does
 * (without it every visitor would be bounced on the first frame).
 *
 * MUST SOFTEN AT LAUNCH (the Pages route's own note): a backer with pledges must
 * always be able to read them, even while the rest of the pledging UI is dark.
 */
export function PledgingUiGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pledgingUi = usePledgingUiEnabled();
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  useEffect(() => {
    if (mounted && !pledgingUi) router.replace("/");
  }, [mounted, pledgingUi, router]);

  return pledgingUi ? <>{children}</> : null;
}
