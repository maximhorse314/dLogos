import Head from "next/head";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { PledgesDashboard } from "@/components/pledges/PledgesDashboard";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";

/**
 * The backer's own pledges (D10: readable from the dashboard even if email fails).
 *
 * WHY THIS PAGE HAS A CLIENT GATE AGAIN. `hooks/usePledgingEnabled.ts` used to redirect this
 * page to `/` on production, and it was deleted because a hardcoded hostname allowlist is a
 * SECOND gate that can only ever agree or disagree with the real one. It is back, pointed at
 * the ONE resolver (`lib/pledging/pledgingUi`), because pledging is not launched: on production
 * this route is a whole surface for a capability nobody has used, reachable from a URL, and
 * nothing else on the site links to it there.
 *
 * THIS MUST SOFTEN AT LAUNCH. The moment real pledgers exist in production, "reachable by
 * nobody" becomes "reachable by people with pledges" — a backer must be able to read their own
 * receipts even while the rest of the pledging UI is dark, because a pause exists to stop money
 * moving and one that also hid a backer's receipts would make the pause itself the thing they
 * could not get answers about. The change then is to render the dashboard for a signed-in
 * caller who HAS pledges and redirect only the rest.
 *
 * The real WRITE gates are untouched and remain the authority: `pledge_saving_enabled` and
 * `pledge_charging_enabled` in `app_configs`, enforced at every write chokepoint, plus
 * `page_config.pledge_enabled` per podcast for creating one.
 */
export default function PledgesPage() {
  const router = useRouter();
  const pledgingUi = usePledgingUiEnabled();

  /*
   * The hook answers false during SSR and on the first client render (g116, the
   * hydration rule), so `mounted` is what separates "pledging is off here" from
   * "we have not read the hostname yet". Without it EVERY visitor is bounced on
   * the first frame, testnet included.
   */
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (mounted && !pledgingUi) void router.replace("/");
  }, [mounted, pledgingUi, router]);

  if (!pledgingUi) {
    // Nothing rather than a flash of someone else's dashboard while the redirect runs.
    return (
      <Head>
        <title>Pledges | dLogos</title>
      </Head>
    );
  }

  return (
    <>
      <Head>
        <title>Pledges | dLogos</title>
      </Head>
      <PledgesDashboard />
    </>
  );
}
