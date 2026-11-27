import type { frontendAuthService as FrontendAuthServiceInstance } from "@/services/frontendAuthService";

/**
 * THE way client code that can sit in a page's first load reaches the browser auth client
 * (`frontendAuthService`, which bundles supabase-js: ~51 KB gzip). It loads on use: when a fan
 * sends a code, verifies, opens X / Google sign-in, or a call needs their Supabase session.
 *
 * Why: the root layout prefetches the flow steps' and the saved pages' shells, and the router
 * loads each shell's client JS at idle (docs/playbooks/caching.md §7). A static import of the
 * auth client from any module those shells reach puts it in every page's idle download.
 * `authClientImports.test.ts` keeps it that way.
 *
 * Demo mode is unchanged: the service's own constructor picks the demo browser client.
 */
export type FrontendAuth = typeof FrontendAuthServiceInstance;

let pending: Promise<FrontendAuth> | null = null;

export function loadFrontendAuth(): Promise<FrontendAuth> {
  pending ??= import("@/services/frontendAuthService").then(
    (m) => m.frontendAuthService,
    (error: unknown) => {
      // A failed chunk load (offline, a new deploy) must not stick: the next call tries again.
      pending = null;
      throw error;
    },
  );
  return pending;
}

/** Start the load ahead of the press (an email being typed), so "Send code" does not wait for it. */
export function preloadFrontendAuth(): void {
  loadFrontendAuth().catch(() => {
    // The press that needs it loads it again and reports the failure.
  });
}
