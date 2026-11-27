"use client";

import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";

/**
 * The client-only gate on chrome menu items, answered exactly as
 * production answers them. Only ever rendered inside an opened menu (after an
 * interaction), so reading `window` here can't cause a hydration mismatch.
 *
 * - `pledging-ui`: "My pledges" (TopNavbar) — `usePledgingUiEnabled`, the host
 *   allow-list seeded from the server's Host header, else the PostHog flag.
 */
export type ChromeGateKey = "pledging-ui";

export function useChromeGates(): Record<ChromeGateKey, boolean> {
  const pledgingUi = usePledgingUiEnabled();
  return { "pledging-ui": pledgingUi };
}

