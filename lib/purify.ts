/**
 * Isomorphic DOMPurify singleton — the ONLY place in this codebase that
 * should import a DOMPurify implementation. Everything else (share-cards,
 * blog allowlist, etc.) should `import { DOMPurify } from "@/lib/purify"`.
 *
 * Why not `isomorphic-dompurify`?
 *   `isomorphic-dompurify@2.x` bundles `jsdom@28`, which transitively requires
 *   `html-encoding-sniffer@6` which does a `require()` of the ESM-only
 *   `@exodus/bytes`. On Vercel's serverless Node runtime this throws
 *   `ERR_REQUIRE_ESM` at module load and crashes any page or API route that
 *   pulls in the chain. We sidestep the whole jsdom dependency by pairing
 *   plain `dompurify` (CJS) with `linkedom`'s lightweight server-side
 *   `window` — which we already use elsewhere for DOM parsing.
 *
 * Behavior:
 *   - Browser: `dompurify`'s default export is already a fully-initialised
 *     instance bound to the real `window`; we return it as-is.
 *   - Node:    we feed it a `linkedom` window. `addHook`, `sanitize`, and the
 *     `Config` shape are identical to the browser API surface we use.
 */
import _DOMPurify from "dompurify";
import type { Config } from "dompurify";
import { parseHTML } from "linkedom";

function createPurify() {
  if (typeof window !== "undefined") {
    // In the browser the default export is already a fully-initialised
    // DOMPurify instance bound to the real `window`.
    return _DOMPurify as unknown as ReturnType<typeof _DOMPurify>;
  }
  const { window: serverWindow } = parseHTML("<!doctype html><html><body></body></html>");
  // linkedom's window is structurally compatible with the subset of DOM APIs
  // DOMPurify reaches for. Cast through unknown because the typings on the
  // factory expect a full browser Window.
  return _DOMPurify(serverWindow as unknown as Window & typeof globalThis);
}

export const DOMPurify = createPurify();
export type { Config };
