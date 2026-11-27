"use client";

import { startTransition, useEffect, useState } from "react";
import { ThemeProvider } from "next-themes";
import { PostHogProvider } from "posthog-js/react";
import posthogDefault from "posthog-js";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PledgingUiHostProvider } from "@/lib/pledging/pledgingUi";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { initPosthog } from "@/app/_shared/analytics/initPosthog";
import { SIGNED_OUT_LIGHT_SCRIPT } from "@/utils/authHint";
import { useSignedOutLightTheme } from "@/app/_shared/islands/viewer/signedOutTheme";

/**
 * The App Router tree's client providers — the ONE client boundary above the
 * route. Everything under it can still be a Server Component; a provider
 * being a Client Component does not force its children to be.
 *
 * Deliberately smaller than `pages/_app.tsx`'s provider stack, and smaller
 * than an earlier draft of this file:
 *
 * - **No `QueryClientProvider`, no `SWRConfig`.** This page uses neither —
 *   reads are Server Components `await`ing loaders, list state is
 *   searchParams + `<Link>`, and Phase 1.5's writes are Server Actions. See
 *   `docs/routes/nomination.md` for the deviation from
 *   the old CLAUDE.md's TanStack rule (superseded by CLAUDE.md §3 rule 8) and why it's deliberate here.
 * - **No `SessionContextProvider`** (`@supabase/auth-helpers-react`) — its
 *   only consumers are the notification bell and `useNotifications`, which
 *   live in chrome this route does not mount (Phase 2).
 * - **No `BrandProvider`** — resolves to `dlogos` on the server always; the
 *   brand fork is resolved from the Host header in the layout and passed as
 *   a plain value where needed.
 *
 * `next-themes` 0.2.1 ships no `"use client"` of its own, so it can only be
 * imported from a module that has one. That is this file.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const forcedTheme = useSignedOutLightTheme();
  // Same lazy init as `pages/_app.tsx`: the heavy `posthog-js` SDK stays out
  // of the initial chunk, and the Provider's element type stays stable across
  // the load (swapping a Fragment for a Provider once it resolves remounts
  // the whole subtree — see the note in `_app.tsx`).
  const [posthogInstance, setPosthogInstance] = useState<any>(null);
  useEffect(() => {
    let cancelled = false;
    void initPosthog().then((ph) => {
      // A transition: a context change above the page must not client-render a boundary still
      // hydrating (see `useSignedOutLightTheme`).
      if (!cancelled && ph) startTransition(() => setPosthogInstance(ph));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    // Until the lazy init resolves: posthog-js's default instance (already in the chunk through
    // `posthog-js/react`), which the provider falls back to anyway, minus its warning on every
    // render and its keyless `init`.
    <PostHogProvider client={posthogInstance ?? posthogDefault}>
      <ThemeProvider
        attribute="class"
        defaultTheme="light"
        forcedTheme={forcedTheme}
        disableTransitionOnChange
      >
        <script dangerouslySetInnerHTML={{ __html: SIGNED_OUT_LIGHT_SCRIPT }} />
        <PledgingUiHostProvider hostname={DEPLOYMENT_HOSTNAME}>
          <TooltipProvider>{children}</TooltipProvider>
          {/* Same sonner setup as AppLayout — the page's actions and the flow toast through it. */}
          <Toaster
            position="top-center"
            richColors
            closeButton
            toastOptions={{ className: "border border-white/10 bg-[#101010] text-white" }}
          />
        </PledgingUiHostProvider>
      </ThemeProvider>
    </PostHogProvider>
  );
}
