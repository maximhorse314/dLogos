import { createContext, createElement, useContext, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { isPledgingUiHost } from "./hostname";

/**
 * IS THE PLEDGING UI ON? ONE ANSWER, FOR EVERY SURFACE.
 *
 * Pledging is built and its server switches are wired. Rather than each surface
 * deciding for itself — which is
 * how `hooks/usePledgingEnabled.ts` (a three-hostname allowlist that its own
 * docstring told the reader to delete) ended up disagreeing with the real gates —
 * every pledging affordance reads THIS hook, and it is the only place the question
 * is answered.
 *
 * WHAT THIS IS NOT. It is a DISPLAY gate and nothing else. The write authority is
 * still server-side and fail-closed: `pledge_saving_enabled` / `pledge_charging_enabled`
 * in `app_configs`, enforced at every write chokepoint, plus the per-podcast switch
 * `page_config.pledge_enabled` and a nomination's own override (lib/pledging/pledgeSwitch.ts).
 * Turning this on does not make a pledge possible; turning it off does not
 * make one safe. A surface that is gated here is gated because a fan should not SEE it,
 * not because the request behind it would succeed.
 *
 * THE RULE:
 *   - localhost / 127.0.0.1 -> ON. It is what you are building.
 *   - testnet.dlogos.xyz -> ON. It is where this is reviewed.
 *   - *.vercel.app previews -> ON, so a branch preview shows the work.
 *   - dlogos.xyz and www.dlogos.xyz -> ON since 2026-10-08. The show switch and the
 *     app_configs saving switch decide what a fan can actually do there.
 *   - any hostname we do not recognise -> OFF unless the PostHog
 *     flag `pledging-v1` is explicitly true. `useFeatureFlagEnabled` returns
 *     `undefined` until PostHog has answered, and undefined must never read as
 *     "ship it" — so the default is off and it fails closed.
 *
 * This mirrors how the app already treats flags (a21, and `useNominateFlowCutover`
 * for the same shape): consulted where production is, default-enabled where it is not.
 */

export const PLEDGING_UI_FLAG = "pledging-v1";

/**
 * THE HOSTNAME THE SERVER SAW, for pages that render this UI server-side.
 *
 * Empty by default, which is every page that does not provide one, and those behave
 * exactly as before: false through SSR and the first client render, true a beat after.
 *
 * A page opts in by returning `ssrHostname` from getServerSideProps (`_app` feeds it
 * here). It may only do so if it is NOT cached across hostnames -- one deployment can
 * be reached at both a *.vercel.app alias and a custom domain, and those two resolve
 * this differently, so a shared cache entry would serve one host the other's answer.
 * The nomination page qualifies: it sends `Cache-Control: private, no-store`.
 */
const SsrHostnameContext = createContext<string | null>(null);

export function PledgingUiHostProvider({
  hostname,
  children,
}: {
  hostname: string | null;
  children: ReactNode;
}) {
  // createElement rather than JSX so this stays a .ts module and the ~20 files that
  // import the hook keep importing it from the same path.
  return createElement(SsrHostnameContext.Provider, { value: hostname }, children);
}

/**
 * Re-exported from `./hostname`, where the implementation now lives.
 *
 * It moved because this module also creates a React context and calls
 * client hooks (`useSyncExternalStore`): a React Server Component that imports the host parser
 * from here would pull all of that into the server graph, and Next refuses to
 * compile that. Keeping the re-export means no existing caller had to change,
 * and there is still exactly one implementation.
 */
export { hostnameFromHostHeader, isPledgingUiHost } from "./hostname";

/**
 * The pure resolver: hostname plus whatever PostHog has said about the flag.
 *
 * `flag` is `undefined` while PostHog is still loading (or has no such flag), and
 * that case is deliberately indistinguishable from `false` — an unanswered flag is
 * not permission.
 */
export function resolvePledgingUi(
  hostname: string | null | undefined,
  flag: boolean | undefined
): boolean {
  if (isPledgingUiHost(hostname)) return true;
  return flag === true;
}

/**
 * The hook every pledging surface calls.
 *
 * WITHOUT A SEEDED HOSTNAME IT RETURNS FALSE DURING SSR AND ON THE FIRST CLIENT RENDER,
 * and that was load-bearing rather than lazy: reading `window.location.hostname` during
 * render on a page that is cached across hostnames makes the server's HTML and the
 * client's first render disagree — the hydration mismatch g116 records.
 *
 * The cost was that every pledging surface was ABSENT FROM THE SSR HTML. On the
 * nomination page that meant a crawler was served `<section id="pledges"></section>` —
 * an empty 174-byte div where the money, the backers and the cause should be — and a
 * reader watched the whole section appear a beat late.
 *
 * So the mismatch is now avoided by ANSWERING ON THE SERVER rather than by declining to
 * answer: a page that knows its own hostname provides it (see PledgingUiHostProvider),
 * the server and the first client render read the same value, and there is nothing to
 * mismatch. A page that provides nothing keeps the old behaviour exactly.
 *
 * The hostname is a `useSyncExternalStore` read: the server render and hydration take the
 * seeded value, and React re-renders with `location.hostname` right after hydrating. A
 * component mounted later (no hydration) reads the real hostname on its first render.
 */
export function usePledgingUiEnabled(): boolean {
  const flag = useFeatureFlagEnabled(PLEDGING_UI_FLAG);
  const ssrHostname = useContext(SsrHostnameContext);

  const hostname = useSyncExternalStore(noopSubscribe, browserHostname, () => ssrHostname);

  // Nothing seeded and not hydrated yet: the server said nothing about pledging, so
  // neither do we.
  if (hostname === null) return false;
  return resolvePledgingUi(hostname, flag);
}

// The hostname never changes under a mounted page, so there is nothing to subscribe to.
const noopSubscribe = () => () => {};
const browserHostname = (): string => window.location.hostname;
