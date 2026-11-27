import Head from "next/head";
import { SWRConfig } from "swr";
import { recordScreen } from "@/lib/navigation/lastScreen";
import { useRouter, Router } from "next/router";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { SignedOutLightTheme } from "@/components/theme/SignedOutLightTheme";
import { fontRootCss } from "@/lib/fonts";

// supabase
import { SessionContextProvider } from "@supabase/auth-helpers-react";

// hooks
import { useAuthState } from "@/hooks/useAuthState";

// utils
import { configureSessionRecording, releaseEventsHeldUntilReady } from "@/utils/analytics";

// components
import AppLayout from "@/components/ui/layouts/AppLayout";
import MetaPixel from "@/components/analytics/MetaPixel";

// interfaces
import type { AppProps } from "next/app";
import type { NextPage } from "next";
import type { ReactElement, ReactNode } from "react";

type NextPageWithLayout = NextPage & {
  getLayout?: (page: ReactElement) => ReactNode;
};

// styles
import "styles/global.css";
import "styles/blog-prose.css";

import { QueryClient, QueryClientProvider, HydrationBoundary } from "@tanstack/react-query";
import { PledgingUiHostProvider } from "@/lib/pledging/pledgingUi";
import { DEFAULT_QUERY_OPTIONS } from "@/lib/queryConfig";
import { PostHogProvider } from "posthog-js/react";
import posthogDefault from "posthog-js";
import { frontendAuthService } from "@/services/frontendAuthService";
import { BrandProvider, useBrand } from "@/contexts/BrandContext";
import { assertProdSiteUrl } from "@/lib/seo";

assertProdSiteUrl();

// SWR cache map - created at module level to persist across re-renders
// This prevents data from disappearing when the provider function is re-invoked
const swrCacheMap = new Map<string, { data: unknown }>();

// PostHogProvider is statically imported (small — only the React context).
// The heavy `posthog-js` SDK still lazy-loads via the dynamic import below.
// Statically rendering the Provider keeps the tree's element type stable: a
// previous version conditionally swapped between `<Fragment>` and `<Provider>`
// once the SDK loaded, and React treated those as different parents and
// unmounted/remounted the whole subtree (AppShell, LeftSidebar, queries),
// causing a sidebar-favorites flicker on every refresh.
/**
 * Until the lazy init below hands its instance over, the provider gets posthog-js's default
 * instance (already bundled by `posthog-js/react`), the one it would fall back to anyway. Passed
 * explicitly, the provider neither warns on every render nor calls `init` without a key.
 */
function PostHogWrapper({ client, children }: { client: any; children: React.ReactNode }) {
  return <PostHogProvider client={client ?? posthogDefault}>{children}</PostHogProvider>;
}

function BrandThemeEnforcer() {
  const brand = useBrand();
  const { setTheme } = useTheme();
  useEffect(() => {
    if (brand.forceDarkMode) setTheme("dark");
  }, [brand.forceDarkMode, setTheme]);
  return null;
}

interface PageProps {
  children: React.ReactNode;
  initialAuthSignal: boolean;
}

const Page = ({ children, initialAuthSignal }: PageProps) => {
  const { pathname } = useRouter();
  const { userInfo } = useAuthState();
  const brand = useBrand();

  // Use AppLayout for "/" always (new explore landing)
  // Use direct render (no layout) for landing pages (for-fans, podcasters, nominate when logged out)
  // Podcast Shaper always uses landing layout (no app shell)
  const isLandingPageNoAuth = pathname === "/for-fans" || pathname === "/podcasters" ||
    pathname === "/about-us" ||
    (pathname === "/podcasts/nominate" && !userInfo) ||
    brand.id === "podcastshaper";

  if (isLandingPageNoAuth) {
    return <>{children}</>;
  }

  return (
    <AppLayout initialAuthSignal={initialAuthSignal}>
      {children}
    </AppLayout>
  );
};

interface AppWithProvidersProps {
  children: React.ReactNode;
  pageProps: any;
}

const AppWithProviders = ({ children, pageProps }: AppWithProvidersProps) => {
  const [queryClient] = useState(
    () =>
      // Freshness is configured in ONE place — lib/queryConfig.ts. Do not
      // inline options here; a second copy is how the app's default and the
      // knob meant to move it drift apart.
      new QueryClient({ defaultOptions: DEFAULT_QUERY_OPTIONS })
  );
  const { userInfo } = useAuthState();
  const supabaseClient = frontendAuthService.getClient();

  // Configure session recording based on user type
  useEffect(() => {
    if (userInfo?.email) {
      const timer = setTimeout(() => {
        configureSessionRecording(userInfo.email);
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [userInfo?.email]);

  return (
    <QueryClientProvider client={queryClient}>
      <HydrationBoundary state={pageProps.dehydratedState}>
        {/*
          The hostname the SERVER saw, for pages that render pledging UI server-side.
          Undefined on every page that does not return it, and those keep the old
          behaviour: usePledgingUiEnabled answers false until it has mounted.

          Here rather than in each page because the question has exactly one answer per
          page (the hook's own rule), and the nomination page alone reads it from five
          components that never meet in the tree.
        */}
        <PledgingUiHostProvider hostname={pageProps.ssrHostname ?? null}>
          <SessionContextProvider
            supabaseClient={supabaseClient}
            initialSession={pageProps.initialSession}
          >
            <Page initialAuthSignal={!!pageProps.initialAuthSignal}>{children}</Page>
          </SessionContextProvider>
        </PledgingUiHostProvider>
      </HydrationBoundary>
    </QueryClientProvider>
  );
};

const MyApp = ({ Component, pageProps }: AppProps & { Component: NextPageWithLayout }) => {
  const router = useRouter();
  // The trail of screens this tab has been on, so a full-screen flow (Spin) can return the fan to where they were.
  useEffect(() => {
    recordScreen(window.location.pathname + window.location.search);
    const onRoute = (url: string) => recordScreen(url);
    Router.events.on("routeChangeComplete", onRoute);
    return () => Router.events.off("routeChangeComplete", onRoute);
  }, []);

  // Scroll to top on route change (but not on shallow query param changes)
  useEffect(() => {
    let previousPathname = router.pathname;

    const handleRouteChange = (url: string) => {
      // Only scroll to top if the pathname actually changed (not just query params)
      const newPathname = url.split("?")[0];
      if (newPathname !== previousPathname) {
        window.scrollTo(0, 0);
        previousPathname = newPathname;
      }
    };

    Router.events.on("routeChangeComplete", handleRouteChange);

    return () => {
      Router.events.off("routeChangeComplete", handleRouteChange);
    };
  }, [router.pathname]);

  // Lazy-load and initialize PostHog (keeps it out of the critical JS bundle)
  const [posthogInstance, setPosthogInstance] = useState<any>(null);
  useEffect(() => {
    // No project key (a local or preview environment without analytics): nothing to start.
    if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return;
    import("posthog-js").then(({ default: ph }) => {
      try {
        ph.init(process.env.NEXT_PUBLIC_POSTHOG_KEY as string, {
          api_host: "https://us.i.posthog.com",
          person_profiles: "always",
          loaded: (posthog: any) => {
            if (process.env.NODE_ENV === "development") posthog.debug();
            // Page views fired on mount ran before this init; send them now.
            releaseEventsHeldUntilReady();
          },
          autocapture: true,
          on_xhr_error: () => {
            if (process.env.NODE_ENV === "development") {
              console.log("PostHog request failed, likely blocked by an adblocker");
            }
          }
        });
        setPosthogInstance(ph);
      } catch (e) {
        if (process.env.NODE_ENV === "development") {
          console.error("Error initializing PostHog:", e);
        }
      }
    });
  }, []);

  // Pages with getLayout render bare — no providers, no layout
  if (Component.getLayout) {
    return Component.getLayout(<Component {...pageProps} />);
  }

  return (
    <>
      <MetaPixel />
      <Head>
        {/* next/font's three families, as `:root` custom properties.
            `_app` cannot put a className on <html> (next/font may not be
            imported from `_document`), and a wrapper <div> here would not reach
            anything rendered through a portal — which is every Radix dialog in
            the app. On `:root` they cover the document either way. */}
        <style id="font-vars" dangerouslySetInnerHTML={{ __html: fontRootCss }} />
        <meta
          name="viewport"
          content="minimum-scale=1, initial-scale=1, width=device-width, shrink-to-fit=no, viewport-fit=cover"
        />
        {/* No font preloads here. There used to be six — the same three static
            Author faces listed twice — and after the move to next/font nothing
            on a page renders from them: they are kept in public/ only because
            the canvas/share-card renderers fetch them by URL at runtime
            (lib/canvas-share/fonts.ts, lib/admin-share-cards/backgrounds.ts).
            next/font emits its own preload for the face that actually renders. */}
      </Head>
      <BrandProvider>
        <SignedOutLightTheme initialAuthSignal={!!pageProps.initialAuthSignal}>
          <BrandThemeEnforcer />
          <SWRConfig
            value={{
              fetcher: (resource, init) => {
                const headers: {
                  Authorization?: string;
                } = {};

                if (init?.headers) {
                  Object.assign(headers, init.headers);
                }

                if (resource.includes("undefined") === true) {
                  return Promise.resolve(null);
                }

                return fetch(resource, {
                  ...init,
                  headers,
                }).then((res) => res.json());
              },
              errorRetryCount: 3,
              provider: () => swrCacheMap as Map<string, any>,
            }}
          >
            <PostHogWrapper client={posthogInstance}>
              <AppWithProviders pageProps={pageProps}>
                <Component {...pageProps} />
              </AppWithProviders>
            </PostHogWrapper>
          </SWRConfig>
        </SignedOutLightTheme>
      </BrandProvider>
    </>
  );
};

export default MyApp;
