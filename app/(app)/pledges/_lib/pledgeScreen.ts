import { useEffect, useState } from "react";
import type { PledgeContract } from "@/interfaces/pledge";
import { fanAccessToken } from "@/app/_shared/lib/fanAccessToken";
import { loadPledgeConfirmation, loadPledgeDetail } from "./actions";

/**
 * The per-pledge Stripe screens' reads (`/pledges/[id]/complete`, `/update-card`), over the
 * `/pledges` Server Actions with the fan's token read fresh per call. The pledge is private money
 * data, so it is read in the browser after mount; a signed-out fan or someone else's id reads as
 * not found. A failed re-read keeps the pledge on screen.
 */
export function usePledgeDetail(pledgeId: string) {
  const [state, setState] = useState<{ pledge: PledgeContract | null; isLoading: boolean }>({ pledge: null, isLoading: true });
  const [reads, setReads] = useState(0);

  useEffect(() => {
    let live = true;
    void (async () => {
      const result = await loadPledgeDetail(await fanAccessToken(), pledgeId).catch(() => null);
      if (!live) return;
      const read = result?.success && result.data ? result.data.pledge : null;
      setState((current) => ({ pledge: read ?? current.pledge, isLoading: false }));
    })();
    return () => {
      live = false;
    };
  }, [pledgeId, reads]);

  return { ...state, refresh: () => setReads((n) => n + 1) };
}

const CONFIRMATION_POLL_ATTEMPTS = 12;
const CONFIRMATION_POLL_INTERVAL_MS = 1200;

/**
 * Waits for the webhook to confirm a pledge after its retry payment: 12 looks, 1.2 s apart. The
 * contract once confirmed; null when it failed, a look failed, or no answer came in time.
 */
export async function waitForPledgeConfirmation(podcastId: string, pledgeId: string): Promise<PledgeContract | null> {
  for (let attempt = 0; attempt < CONFIRMATION_POLL_ATTEMPTS; attempt += 1) {
    const result = await loadPledgeConfirmation(await fanAccessToken(), podcastId, pledgeId).catch(() => null);
    if (!result?.success || !result.data || result.data.kind === "failed") return null;
    if (result.data.kind === "confirmed") return result.data.pledge;
    await new Promise((resolve) => setTimeout(resolve, CONFIRMATION_POLL_INTERVAL_MS));
  }
  return null;
}
