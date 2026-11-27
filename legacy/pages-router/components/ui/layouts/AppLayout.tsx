import * as React from "react";
import { useRouter } from "next/router";
import { useEffect, useState, useRef } from "react";
import { useFeatureFlagEnabled } from "posthog-js/react";
import Link from "next/link";
import dynamic from "next/dynamic";

// components
import Navbar from "@/components/Navbar";
import { Toaster } from "components/ui/toaster";
import { Toaster as SonnerToaster } from "sonner";
import SEOHead from "@/components/SEOHead";
import { AppShell } from "@/components/AppShell";
import { DelphiNavChrome } from "@/components/explore-delphi/DelphiNavChrome";
import { SidebarProvider } from "@/contexts/SidebarContext";
import { AuthBanner } from "@/components/auth/AuthBanner";
import { SiteFooter } from "@/components/footer/SiteFooter";

// OnboardingFlow (~2000 lines + KOLSearch/PodcastSearch/NominationSuggestionDeck/
// framer-motion) is mounted unconditionally here on every page, but internally
// returns null unless a user is actively mid-onboarding (see its own
// `if (!showOnboarding) return null`). Dynamic-import so its code isn't parsed
// on every page load for a flow almost nobody is in.
const OnboardingFlow = dynamic(
  () => import("@/components/auth/OnboardingFlow").then((m) => m.OnboardingFlow),
  { ssr: false }
);

// hooks
import { useAuthState } from "@/hooks/useAuthState";
import { useChromeAuthSignal } from "@/hooks/useChromeAuthSignal";
import { PendingFlowResume } from "@/components/nominate/PendingFlowResume";
import { useBrand } from "@/contexts/BrandContext";

interface AppLayoutProps {
  children: React.ReactNode;
  className?: string;
  initialAuthSignal?: boolean;
}

export const AppLayout: React.FC<AppLayoutProps> = ({
  children,
  className,
  initialAuthSignal = false,
}) => {
  const router = useRouter();
  const { pathname, asPath } = router;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const { userSignedIn, isLoaded } = useAuthState();
  const petitionFlagValue = useFeatureFlagEnabled("petition-features");

  const brand = useBrand();
  const isHome = pathname === "/";
  const isPodcastersPage = pathname === "/podcasters";

  // Cookie-derived first, live auth after hydrate — the same self-correcting
  // signal AppShell keeps in `authForShell`. Reading `userSignedIn` directly
  // would render the signed-out chrome on the server for EVERY visitor and
  // then swap it, which is the Navbar-logo flash both files are written to
  // avoid.
  // Held while a nominate flow is open: the delphi Nav owns its own "Start a
  // nomination" modal, and swapping it for the TopNavbar on sign-in unmounted
  // the flow mid-vote (see useChromeAuthSignal).
  const authForNavbar = useChromeAuthSignal(initialAuthSignal);

  // "/" is a landing page only for a signed-OUT visitor. Signed in it renders
  // the fan dashboard, which is app chrome: sidebar + TopNavbar, not the
  // landing's bare nav. Computed here rather than beside `isHome` because it
  // depends on authForNavbar above.
  const isLandingPage = (isHome && !authForNavbar) || pathname === "/home";

  // Mirrors AppShell.shouldShowAppShell, auth conjunct included: the shell is
  // signed-in chrome, so a logged-out visitor keeps the regular <Navbar> at
  // every width instead of having it hidden behind a TopNavbar that never
  // renders. If these two ever disagree the page shows two navbars or none.
  const shellWillShow = authForNavbar && !isLandingPage && !isPodcastersPage && brand.id !== "podcastshaper";
  // Both "/" variants mount the <SiteFooter> inside the page — the
  // signed-out landing and the signed-in dashboard alike — so the layout's
  // own footer stands down for either, or the page wears two (g59). The legacy
  // Navbar stands down too: signed out the landing brings its own fixed Nav,
  // signed in AppShell brings TopNavbar.
  const delphiHome = isHome;

  // ...but only the signed-OUT landing brings its own fixed <Nav>. Signed in,
  // "/" is the fan dashboard, and its bar comes from the app chrome: AppShell's
  // TopNavbar on desktop, the legacy <Navbar /> on mobile. Standing the legacy
  // bar down for BOTH variants left a signed-in visitor on mobile with no
  // header at all and no way off the dashboard.
  const delphiHomeOwnsNav = isHome && !authForNavbar;

  // Signed OUT, every AppLayout route wears the landing's <Nav>. The legacy
  // <Navbar> is DEPRECATED as signed-out chrome — its only remaining roles are
  // the signed-in MOBILE bar (PR #2058) and Podcast Shaper's brand chrome.
  // "/" stands down because both its variants bring their own bar
  // (delphiHomeOwnsNav signed out, AppShell signed in). Signed IN is
  // unchanged: AppShell's TopNavbar on desktop, legacy Navbar on mobile.
  //
  // Two treatments, decided by route family (see DelphiNavChrome):
  // - Browse indexes and the furniture-free content pages (fixed): the bar
  //   stays over the page — the shipped /explore behavior; their toolbars are
  //   built to tuck under it.
  // - Detail pages (inline): the bar sits in the page flow and scrolls
  //   away, so their sticky furniture (NominationSectionNav,
  //   V3SectionNav, V3SectionHeader title rows) keeps sticking at the
  //   scrollport top exactly as it did under the legacy navbar — no
  //   offset cascade through their hardcoded top values.
  const isDelphiBrowseRoute = ["/explore", "/podcasts", "/speakers", "/polls"].includes(pathname);
  // Content pages that own no offset-dependent furniture get the pinned bar too
  // (#374: FAQ/Blog/Privacy/Terms and blog posts). Their padding is section
  // padding, not chrome compensation, and the spacer equals the bar height at
  // both breakpoints, so fixed+spacer is layout-identical at scroll 0. The
  // pattern is listed as the route pattern ("/blog/[slug]"), which is what
  // router.pathname returns for a post. Blog posts' own sticky ToC (BlogToc
  // top-24, 96px) clears the 76px bar, so it does not need an offset bump.
  const isDelphiFixedNavRoute =
    isDelphiBrowseRoute ||
    ["/faq", "/blog", "/blog/[slug]", "/privacy", "/terms"].includes(pathname);
  const showDelphiNav = !authForNavbar && !isHome && brand.id !== "podcastshaper";

  // Only apply feature flag in production
  const [isProduction, setIsProduction] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);
  const petitionFeaturesEnabled = isProduction ? petitionFlagValue : true;

  // Hide body scroll on desktop when not signed in (to prevent double scrollbar)
  // — except on the delphi homepage, which never gets the #app-scroll-container
  // treatment below and so relies on the body itself being the scroller.
  useEffect(() => {
    if (typeof window === "undefined" || delphiHome) return;

    const handleResize = () => {
      const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
      if (!userSignedIn && isLoaded && isDesktop) {
        document.body.style.overflow = "hidden";
        document.documentElement.style.overflow = "hidden";
      } else if (!userSignedIn && isLoaded) {
        // Mobile - allow normal scrolling
        document.body.style.overflow = "";
        document.documentElement.style.overflow = "";
      }
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      document.body.style.overflow = "";
      document.documentElement.style.overflow = "";
    };
  }, [userSignedIn, isLoaded, delphiHome]);

  // Track back/forward (popstate) navigations so we restore scroll instead of
  // resetting to top.
  const isPopState = useRef(false);
  useEffect(() => {
    const handlePopState = () => { isPopState.current = true; };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Save the scroll position of the page being left. Keyed by asPath so when
  // the user navigates back (popstate), we can restore the exact position.
  useEffect(() => {
    const handleRouteChangeStart = () => {
      try {
        const windowY = typeof window !== "undefined" ? window.scrollY : 0;
        const containerY = scrollContainerRef.current?.scrollTop || 0;
        sessionStorage.setItem(
          `scroll:${router.asPath}`,
          JSON.stringify({ windowY, containerY }),
        );
      } catch {}
    };
    router.events.on("routeChangeStart", handleRouteChangeStart);
    return () => router.events.off("routeChangeStart", handleRouteChangeStart);
  }, [router]);

  // After an asPath change:
  // - Back/forward: restore the saved scroll position. SSR pages don't have
  //   their content laid out immediately, so retry across a few frames + a
  //   short timeout so the scroll lands after data/images have expanded the
  //   page height.
  // - Forward nav: reset the custom scroll container to top (existing behavior).
  useEffect(() => {
    if (isPopState.current) {
      isPopState.current = false;
      let raf1 = 0;
      let raf2 = 0;
      let timer: ReturnType<typeof setTimeout> | null = null;
      try {
        const saved = sessionStorage.getItem(`scroll:${asPath}`);
        if (saved) {
          const { windowY, containerY } = JSON.parse(saved) as {
            windowY?: number;
            containerY?: number;
          };
          const restore = () => {
            if (typeof windowY === "number" && windowY > 0) {
              window.scrollTo(0, windowY);
            }
            if (
              scrollContainerRef.current &&
              typeof containerY === "number" &&
              containerY > 0
            ) {
              scrollContainerRef.current.scrollTop = containerY;
            }
          };
          restore();
          raf1 = requestAnimationFrame(() => {
            restore();
            raf2 = requestAnimationFrame(restore);
          });
          timer = setTimeout(restore, 300);
        }
      } catch {}
      return () => {
        if (raf1) cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
        if (timer) clearTimeout(timer);
      };
    }
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [asPath]);

  // Determine if this is a petition detail page (any page starting with /petitions/ but not just /petitions/)
  const isPetitionDetailPage = pathname.startsWith("/petitions/") && pathname !== "/petitions/" && pathname !== "/petitions/new";
  const isShareOrCommentPage = pathname.indexOf("/share") > -1 || pathname.indexOf("/comment") > -1;

  // Determine if this is a podcast detail page (any page starting with /podcasts/ but not just /podcasts/)
  const isPodcastDetailPage = pathname.startsWith("/podcasts/") && pathname !== "/podcasts/";

  // Check if we're on the profile detail page
  // This handles both direct /profiles/:username URLs and rewritten /:username URLs
  // The rewrite rule in next.config.js maps /:username to /profiles/:username internally
  const isProfileDetailPage = pathname.startsWith("/profiles/") && pathname !== "/profiles/";

  // Check if we should show AuthBanner (when not signed in)
  // const isPodcastNominationPage = pathname === "/prototypes/podcast_nomination";
  // const isSpeakersPage = pathname === "/speakers";
  // Note: /:username routes are rewritten to /profiles/:username internally (see next.config.js)
  // const isSpeakerDetailPage = isProfileDetailPage;
  // const shouldShowAuthBanner = isLoaded && !userSignedIn && (
  //   isPodcastDetailPage ||
  //   // isPodcastNominationPage ||
  //   isSpeakersPage ||
  //   isSpeakerDetailPage
  // );

  return (
    <SidebarProvider>
      {/* Only render the default SEOHead when not on a petition detail page or podcast detail page */}
      {(!isPetitionDetailPage || isShareOrCommentPage) && !isPodcastDetailPage && !isProfileDetailPage && <SEOHead />}

      {/* Auth Banner - shown on specific pages when not signed in */}
      {/* {shouldShowAuthBanner && <AuthBanner />} */}

      {/* Hide Navbar on desktop whenever AppShell will show its TopNavbar.
          It also stands down entirely where the delphi Nav takes over, or the
          page wears both bars. */}
      {!delphiHomeOwnsNav && !showDelphiNav && (
        <div className={
          shellWillShow
            ? "md:hidden"
            : ""
        }>
          <Navbar />
        </div>
      )}
      <Toaster />
      {/* Reopens a nominate flow the fan left for X/Google sign-in, on the page
          they left it from. Renders nothing unless there is one. */}
      <PendingFlowResume />
      <SonnerToaster
        position="top-center"
        richColors
        closeButton
        toastOptions={{
          className: "border border-white/10 bg-[#101010] text-white",
        }}
      />

      <AppShell initialAuthSignal={initialAuthSignal}>
        {/* The nested lg-scroll-container is needed only when AppShell isn't
            rendering its own scroll <main> (i.e. on shellless landing routes).
            Tied to shellWillShow rather than auth so the scroll ancestor for
            sticky elements is consistent between SSR and post-hydrate.
            delphiHome opts out too: it brings its own fixed Nav/Footer and
            just wants the native document scrollbar, not the sidebar-styled
            .custom-scrollbar treatment (that utility's dark, stubby thumb
            over an almost-invisible track reads as a second scrollbar). */}
        <div
          ref={scrollContainerRef}
          id="app-scroll-container"
          className={
          !shellWillShow && !delphiHome
            ? "lg:h-screen lg:overflow-y-auto lg:overflow-x-hidden custom-scrollbar"
            : ""
        }>
          <div className="min-h-full flex flex-col">
            {/* Browse indexes and furniture-free content pages keep the fixed
                bar + spacer; everything else gets the inline variant that
                scrolls away with the page. */}
            {showDelphiNav && (
              <DelphiNavChrome variant={isDelphiFixedNavRoute ? "fixed" : "inline"} />
            )}
            <div className="flex-grow">
              {children}
            </div>

            {/* These routes mount the same <SiteFooter> inside the page —
                rendering the global footer under it would stack two footers.
                Exact matches only: /podcasts/[slug] etc. keep the global one.
                /profiles/[username] is the route pattern, so it covers both the
                fan and the speaker view — ProfileLayout mounts the footer for
                both, which is what stops this entry leaving one of them bare. */}
            {!delphiHome &&
              ![
                "/explore",
                "/podcasts",
                "/speakers",
                "/polls",
                "/profiles/[username]",
                "/prototypes/fan-home-dashboard",
                "/prototypes/dialogue-wall",
              ].includes(pathname) && (
                <SiteFooter />
              )}

          {/* No className override: OnboardingFlow's own z-[200] (see its
              render) has to clear the nominate modal's z-[100] when opened
              from the new Favorites-tab CTA (#495). Passing "z-50" here
              used to sink it under the modal via cn()'s last-class-wins. */}
          <OnboardingFlow
            email=""
            onComplete={() => { }}
          />
          </div>
        </div>
      </AppShell>
    </SidebarProvider>
  );
};

export default AppLayout;
