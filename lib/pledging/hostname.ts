/**
 * The Host-header → hostname parser, kept in a module with NO React in it.
 *
 * It lives here rather than in `./pledgingUi` — its only caller for most of its
 * life — because that module creates a React context and calls `useState`/
 * `useEffect` at module scope. A React SERVER Component that imports a helper
 * from it drags all of that into the server graph, and Next refuses to compile
 * the result. The App Router nomination route needs this parser on the server
 * (to answer `usePledgingUiEnabled` from the real Host header instead of an
 * after-mount `window.location` read), so the parser had to come out.
 *
 * `pledgingUi.ts` re-exports it, so every existing client caller is unchanged
 * and there is still exactly one implementation.
 */

/**
 * A Host header reduced to what `window.location.hostname` would say.
 *
 * The two are NOT the same string and the difference decides the answer: the
 * header carries the port (`localhost:3000`), `location.hostname` never does,
 * and ALWAYS_ON_HOSTNAMES is keyed on the bare name. Seeding the raw header
 * would make a dev box resolve false on the server and true on the client — the
 * exact hydration mismatch the seed exists to remove.
 *
 * IPv6 literals arrive bracketed (`[::1]:3000`), so the port is split from the
 * right.
 */
export function hostnameFromHostHeader(host: string | null | undefined): string | null {
  if (!host) return null;
  const trimmed = host.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed.startsWith("[")) {
    const close = trimmed.indexOf("]");
    return close === -1 ? trimmed : trimmed.slice(0, close + 1);
  }
  const colon = trimmed.lastIndexOf(":");
  return colon === -1 ? trimmed : trimmed.slice(0, colon);
}

/**
 * Hostnames where the pledging UI is on outright, no flag consulted.
 *
 * Production joined on 2026-10-08. The server pages (the nomination page's Pledges
 * section, the journey's pledge step) can only read this list, never the client-only
 * `pledging-v1` flag, so leaving production off here kept pledging dark there whatever
 * the flag said. What decides a pledge in production now are the switches that were
 * always the real gates: `page_config.pledge_enabled` per show, and the `app_configs`
 * saving and charging switches (fail-closed, in /admin -> Pledges -> Settings).
 */
const ALWAYS_ON_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "testnet.dlogos.xyz",
  "dlogos.xyz",
  "www.dlogos.xyz",
]);

/**
 * Is this hostname one where pledging UI is on without asking PostHog?
 *
 * Exported so the matrix is testable without a browser or a flag provider. A
 * hostname we do not recognise returns false and falls through to the flag, which
 * is the fail-closed direction.
 */
export function isPledgingUiHost(hostname: string | null | undefined): boolean {
  if (!hostname) return false;
  const host = hostname.toLowerCase();
  if (ALWAYS_ON_HOSTNAMES.has(host)) return true;
  // Branch previews. `.vercel.app` alone is not a preview, it is the apex.
  return host.endsWith(".vercel.app");
}
