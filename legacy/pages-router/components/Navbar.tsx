import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { Search } from "lucide-react";
import {
  ExternalLinkIcon,
  ChevronDownIcon,
} from "@radix-ui/react-icons";

// components
import { MobileMenu } from "@/components/MobileMenu";
import { SearchOverlay } from "@/components/SearchOverlay";
import { AuthenticationFlow } from "@/components/auth/AuthenticationFlow";
import { Button } from "@/components/ui/button";
import { Button as ButtonCustom } from "@/components/ui/atoms/button/Button";
import Grid from "@/components/ui/atoms/grid/Grid";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import Notifications from "./Notifications";


// hooks
import { useAuthState } from "hooks/useAuthState";

// utils
import { isDLogosEmail } from "@/utils/utils";
import { profileUrl } from "@/lib/seo/profileUrl";

// brand
import { useBrand } from "@/contexts/BrandContext";
import { frontendAuthService } from "@/services/frontendAuthService";

// engage
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";

import { ClientOnly } from "@/components/common/ClientOnly";
import { AuthSlotSkeleton } from "@/components/AuthSlotSkeleton";

import { useTheme } from "next-themes";
import { useFeatureFlagEnabled } from "posthog-js/react";

/**
 * LEGACY BAR — being retired; do not extend. Since the signed-out delphi-nav
 * rollout (AppLayout.showDelphiNav, 2026-08-12) its remaining LIVE roles are:
 *  - the signed-in MOBILE bar (AppLayout mounts it md:hidden under the app
 *    shell; this branch was rebuilt to the landing anatomy in PR #2058), and
 *  - LandingLayout, whose only consumers are the legacy marketing pages
 *    /about-us, /for-fans and /podcasts/nominate (all retirement candidates),
 *  - Podcast Shaper brand chrome (that brand normally bypasses AppLayout
 *    entirely via _app's isLandingPageNoAuth, so likely dead already).
 * The desktop grid below is unreachable for signed-out visitors on every
 * AppLayout route — see docs/tech-debt.md "Legacy Navbar / MobileMenu
 * retirement" for the deletion plan.
 */
const Navbar = () => {
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const { pathname, push, query } = useRouter();
  const { userSignedIn, userInfo, isLoaded } = useAuthState();
  const { theme, resolvedTheme } = useTheme();
  const brand = useBrand();
  const engage = useNominateFlow();
  const petitionFlagValue = useFeatureFlagEnabled("petition-features");
  const prototypeFlagValue = useFeatureFlagEnabled("prototype-features");
  
  // Detect if we're in Storybook
  const isStorybook = typeof window !== "undefined" && window.location.href.includes("localhost:6006");

  // Only apply feature flag in production
  const [isProduction, setIsProduction] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);
  const petitionFeaturesEnabled = isProduction ? petitionFlagValue : true;
  console.log(petitionFeaturesEnabled);
  const prototypeFeaturesEnabled = isProduction ? prototypeFlagValue : true;


  // const hideCreateNewLogo = pathname === "/new" || isConnected === false;
  // const isLogoPage = pathname === "/logo/[id]";
  // const forcePublic = query.view === "public";

  // const { data: logo } = useSWR<Logo>(
  //   isLogoPage ? `/api/v1/logos/${query.id}` : null
  // );

  // const showManageLogoButton =
  //   isLogoPage && logo && logo?.owner === user?.userId && forcePublic;

  // const tweetText = (url: string) =>
  //   `Hey ${logo?.speakers
  //     .map((speaker) => `@${speaker.handle}`)
  //     .join(", ")} you are invited to speak — "${logo?.title
  //   }" — please RSVP here: ${url}`;

  // const handleLogout = async () => {
  //   try {
  //     await handleLogOut();
  //     await supabase.auth.signOut();
  //   } catch (error) {
  //     console.error(error);
  //   }
  // };

  // const renderStatsList = () => {
  //   return (
  //     <ul className="flex flex-row flex-grow font-medium gap-4 py-6 xl:max-w-full lg:max-w-full w-full overflow-auto no-scrollbar">
  //       <li>
  //         <p className="truncate text-xs dark:text-gray-300 text-black">
  //           Conversations:{" "}
  //           <Link className="dark:text-sky-300 text-sky-500" href="/">
  //             {stats.isLoading ? "..." : stats.count}
  //           </Link>
  //         </p>
  //       </li>

  //       <li>
  //         <p className="truncate text-xs dark:text-gray-300 text-black">
  //           Speakers:{" "}
  //           <Link className="dark:text-sky-300 text-sky-500" href="/">
  //             {stats.speakers ? stats.speakers : 0}
  //           </Link>
  //         </p>
  //       </li>

  //       <li>
  //         <p className="truncate text-xs dark:text-gray-300 text-black">
  //           Market Cap:{" "}
  //           <Link
  //             className="dark:text-sky-300 text-sky-500 inline-block"
  //             href="/"
  //           >
  //             $0
  //           </Link>
  //         </p>
  //       </li>

  //       <li>
  //         <p className="truncate text-xs dark:text-gray-300 text-black">
  //           Crowdfunded:{" "}
  //           <Link className="dark:text-sky-300 text-sky-500" href="/">
  //             {stats.isLoading ? "$..." : `$${stats.usdCrowdfunded}`}
  //           </Link>
  //         </p>
  //       </li>

  //       <li>
  //         <p className="truncate text-xs dark:text-gray-300 text-black">
  //           Open Proposals:{" "}
  //           <Link className="dark:text-sky-300 text-sky-500" href="/">
  //             {stats.isLoading ? "..." : stats.open}
  //           </Link>
  //         </p>
  //       </li>
  //     </ul>
  //   );
  // };

  const isDLogosUser = isDLogosEmail(userInfo?.email);
  const petitionLink = isDLogosUser ? "/petitions/new" : "/start-petition";
  const homeLink = "/";

  const getLogoSrc = () => {
    if (resolvedTheme === "dark") {
      return brand.logo.dark;
    }
    return brand.logo.light;
  };

  useEffect(() => {
    // Detect if user is on Mac
    setIsMac(/(Mac|iPhone|iPod|iPad)/i.test(navigator.platform));
  }, []);

  const handleLogoClick = (e: React.MouseEvent) => {
    e.preventDefault();
    // If already on the home page, scroll to top instantly
    if (pathname === homeLink) {
      window.scrollTo({ top: 0, behavior: "auto" });
    } else {
      // Navigate to home and scroll to top
      push(homeLink).then(() => {
        window.scrollTo({ top: 0, behavior: "auto" });
      });
    }
  };

  // Handle Cmd+K / Ctrl+K keyboard shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setIsSearchModalOpen(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <>
      <nav className="bg-white dark:bg-[#0e0b16] sticky top-0 z-40">
        {/* Mobile Navigation - hidden entirely on Podcast Shaper */}
        <Grid width="contained" className={`border-b border-gray-200 dark:border-[#251d3a] w-full lg:hidden bg-white dark:bg-[#0e0b16] ${brand.id === "podcastshaper" ? "hidden" : "block"}`}>
          <div className="flex justify-between items-center h-14 md:col-span-12 col-span-2">
            {/* Hamburger far left, then the wordmark — the signed-out landing
                bar's anatomy, so the two read as one product. The full logo
                lockup stays on Podcast Shaper, which has its own brand. */}
            <div className="flex flex-shrink-0 items-center gap-1">
              {brand.id !== "podcastshaper" && (
                <MobileMenu petitionLink={petitionLink} bareTrigger />
              )}
              <Link href={homeLink} prefetch={true} className="flex items-center gap-2 h-8">
                {brand.id === "podcastshaper" ? (
                  <>
                    <img src={getLogoSrc()} alt={brand.name} className="h-8 w-auto" />
                    <span className="text-lg font-semibold text-white whitespace-nowrap">Podcast Shaper</span>
                  </>
                ) : (
                  // Matches the landing wordmark exactly (landing.module.css
                  // .wordmark): Author 350 at 23px, -0.02em. Inline because 350
                  // is not on Tailwind's weight scale, and a near-miss here is
                  // what makes the two bars read as two different products.
                  <span
                    className="text-gray-900 dark:text-white"
                    style={{
                      fontFamily: "Author, sans-serif",
                      fontWeight: 350,
                      fontSize: 23,
                      letterSpacing: "-0.02em",
                    }}
                  >
                    dLogos
                  </span>
                )}
              </Link>
            </div>

            <div className="flex items-center gap-1">
              {brand.id !== "podcastshaper" && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsSearchModalOpen(true)}
                aria-label="Search"
              >
                <Search className="h-5 w-5" />
              </Button>
              )}
              {/* The account affordance, at the far right — the one thing that
                  differs from the signed-out bar, which carries the CTA here.
                  The menu (Profile, Settings, Sign out) is on the hamburger at
                  the far left, so this goes straight to the profile. */}
              {brand.id !== "podcastshaper" && userSignedIn && (
                <Link
                  // "/profiles" has no index route (only "/profiles/[username]"),
                  // so a user without a username yet (QA-14 / Relay #469) would
                  // land on a 404. Home is a safe fallback until one is set.
                  href={userInfo?.username ? profileUrl(userInfo.username) : "/"}
                  aria-label="Your profile"
                  className="ml-0.5 flex-shrink-0"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-purple-600 text-xs font-semibold text-white">
                    {(userInfo?.first_name || userInfo?.email || "U").charAt(0).toUpperCase()}
                  </span>
                </Link>
              )}
            </div>
          </div>
        </Grid>

        {/* Desktop Navigation - always visible on Podcast Shaper */}
        <Grid width="contained" className={`border-b border-gray-200 dark:border-[#251d3a] w-full bg-white dark:bg-[#0e0b16] ${brand.id === "podcastshaper" ? "block" : "lg:block hidden"}`}>
          <div className="flex h-14 items-center gap-4 md:col-span-12 col-span-2">
            {/* Leftmost - Logo */}
            <div className="flex-shrink-0">
              <Link href={homeLink} className="flex items-center gap-2 h-8">
                {brand.id === "podcastshaper" ? (
                  <>
                    <svg width="28" height="28" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M2 2h32L18 17z" fill="#ffffff" opacity="0.95"/>
                      <path d="M2 34h32L18 19z" fill="#ffffff" opacity="0.75"/>
                      <rect x="0" y="0" width="36" height="2.5" rx="1.25" fill="#ffffff"/>
                      <rect x="0" y="33.5" width="36" height="2.5" rx="1.25" fill="#ffffff"/>
                    </svg>
                    <span className="text-lg font-semibold text-white whitespace-nowrap">Podcast Shaper</span>
                  </>
                ) : (
                  <>
                    {/* Tailwind's dark variant still picks the theme, so the
                        correct logo paints immediately and there is no wait on
                        next-themes' resolvedTheme (the black-on-dark flash this
                        replaced). What changes is WHICH ONE IS FETCHED: two
                        <img> toggled with `display` download BOTH — `hidden`
                        does not cancel an image request — and these wordmarks
                        are 66 kB each, on every page, in the navbar AND the
                        footer. A background-image is only fetched when its rule
                        matches. */}
                    <span
                      role="img"
                      aria-label={brand.name}
                      className="block h-8 w-[107px] bg-left bg-no-repeat bg-contain bg-[image:var(--brand-logo-light)] dark:bg-[image:var(--brand-logo-dark)]"
                      style={{
                        "--brand-logo-light": `url(${brand.logo.light})`,
                        "--brand-logo-dark": `url(${brand.logo.dark})`,
                      } as React.CSSProperties}
                    />
                  </>
                )}
              </Link>
            </div>

            {/* Search Bar - hidden on Podcast Shaper */}
            {brand.id !== "podcastshaper" && (
            <div className="flex-1 max-w-md relative ml-4">
              <button
                onClick={() => setIsSearchModalOpen(true)}
                className="w-full flex items-center gap-3 px-4 py-2 rounded-lg border border-gray-300 dark:border-[#3a3152] bg-gray-50 dark:bg-[#0e0b16] hover:border-gray-400 dark:hover:border-[#635a6e] transition-colors text-left"
                aria-label="Open search"
              >
                <Search className="text-gray-500 dark:text-[#7e7287] w-4 h-4" />
                <span className="flex-1 text-sm text-gray-400 dark:text-[#635a6e]">Search podcasts, speakers, nominations...</span>
                <div className="flex items-center gap-1">
                    <kbd className="px-2 py-1 rounded bg-gray-100 dark:bg-[#0e0b16] border border-gray-300 dark:border-[#3a3152] text-xs font-medium text-gray-500 dark:text-[#7e7287]">
                    {isMac ? "⌘" : "Ctrl"}
                  </kbd>
                  <kbd className="px-2 py-1 rounded bg-gray-100 dark:bg-[#0e0b16] border border-gray-300 dark:border-[#3a3152] text-xs font-medium text-gray-500 dark:text-[#7e7287]">
                    K
                  </kbd>
                </div>
              </button>
            </div>
            )}

            {/* Right Side Navigation */}
              <div className="flex items-center ml-auto space-x-2">
              {/* Start a Campaign — purple, opens the engage modal with
                  deferred auth so the user can pick + comment before signing in */}
              {brand.id !== "podcastshaper" && (
                <ButtonCustom
                  variant="primary"
                  size="sm"
                  className="font-medium h-8 px-3 text-sm mx-0"
                  onClick={() =>
                    engage.open({
                      intent: ENGAGE_INTENTS.START_CAMPAIGN,
                      deferAuthUntilSubmit: true,
                    })
                  }
                >
                  Start a Campaign
                </ButtonCustom>
              )}

              {/* Petitions Dropdown - Only show if feature flag is enabled */}
              {petitionFeaturesEnabled && false && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="font-medium text-gray-600 dark:text-[#a89dba] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a]">
                      Petitions
                      <ChevronDownIcon className="h-4 w-4 ml-1" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="z-20 w-56 bg-white dark:bg-[#0e0b16] border-gray-200 dark:border-[#251d3a]" align="start">
                    <DropdownMenuItem asChild className="hover:bg-gray-100 dark:hover:bg-[#251d3a]">
                      <Link href="/petitions?scrollTo=active" className="cursor-pointer">
                        View all petitions
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild className="hover:bg-gray-100 dark:hover:bg-[#251d3a]">
                      <Link href={petitionLink} className="cursor-pointer">
                        Start a petition
                      </Link>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {/* Log in / User indicator */}
              <ClientOnly fallback={<AuthSlotSkeleton />}>
                {userSignedIn ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-[#171226] border border-gray-200 dark:border-[#333] hover:bg-gray-200 dark:hover:bg-[#251d3a] transition-colors cursor-pointer">
                        <div className="w-6 h-6 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white text-xs font-semibold">
                          {(userInfo?.first_name || userInfo?.email || "U").charAt(0).toUpperCase()}
                        </div>
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300 max-w-[120px] truncate">
                          {userInfo?.first_name || userInfo?.email?.split("@")[0] || "Signed in"}
                        </span>
                        <ChevronDownIcon className="h-4 w-4 text-gray-500" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-48 bg-white dark:bg-[#0e0b16] border-gray-200 dark:border-[#251d3a]" align="end">
                      <DropdownMenuItem
                        className="hover:bg-gray-100 dark:hover:bg-[#251d3a] cursor-pointer text-red-600 dark:text-red-400"
                        onClick={async () => {
                          await frontendAuthService.signOut();
                          window.location.reload();
                        }}
                      >
                        Sign out
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : (
                <AuthenticationFlow
                  trigger={
                    <Button
                      variant="ghost"
                      size="sm"
                      className="font-medium text-gray-600 dark:text-[#a89dba] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                    >
                      Log in
                    </Button>
                  }
                />
                )}
              </ClientOnly>

              {/* Admin Dashboard - Only show for dLogos users */}
              {/* {isLoaded && isDLogosUser && (
                <Button
                  variant="outline"
                  size="default"
                  className="font-medium font-author text-lg bg-yellow-400/20 hover:bg-yellow-300/70 dark:bg-yellow-400/20 dark:hover:bg-yellow-400/70"
                  onClick={() => {
                    push("/admin");
                  }}
                  disabled={pathname === "/admin"}
                >
                  Admin
                </Button>
              )} */}

              {/* Prototypes Dropdown - Only show if feature flag is enabled */}
              {/* {prototypeFeaturesEnabled && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="default" className="font-medium font-author text-lg">
                      <span className="flex items-center gap-2">
                        Prototypes
                        <span className="bg-amber-500 text-white text-xs px-2 py-0.5 rounded-full font-normal">
                          Internal
                        </span>
                      </span>
                      <ChevronDownIcon className="h-4 w-4 ml-1" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="z-20 w-56" align="end">
                    <DropdownMenuItem asChild>
                      <Link href="/prototypes" className="cursor-pointer">
                        View all prototypes
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/prototypes/topics" className="cursor-pointer">
                        Topics
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/prototypes/podcast_nomination" className="cursor-pointer">
                        Podcast nomination
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/prototypes/podcast-pledging" className="cursor-pointer">
                        Podcast pledging
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <a 
                        href="https://cursor-pods.vercel.app/" 
                        target="_blank" 
                        rel="noopener noreferrer" 
                        className="cursor-pointer flex items-center gap-2"
                      >
                        AI-Native Episode Pages
                        <ExternalLinkIcon className="h-3 w-3" />
                      </a>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <a 
                        href="https://sprightly-granita-17f7a5.netlify.app/" 
                        target="_blank" 
                        rel="noopener noreferrer" 
                        className="cursor-pointer flex items-center gap-2"
                      >
                        Dialogue Generator
                        <ExternalLinkIcon className="h-3 w-3" />
                      </a>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )} */}

                {brand.id !== "podcastshaper" && <MobileMenu petitionLink={petitionLink} hideAuthButton={true} />}
              </div>
            </div>
        </Grid>

        {/* Mobile bottom section - kept minimal */}
        <div className="w-full lg:hidden flex justify-end items-center px-4 sm:px-8">
          {/* Additional mobile controls can go here if needed */}
        </div>
      {/* Search Overlay */}
      <SearchOverlay
        isOpen={isSearchModalOpen}
        onClose={() => setIsSearchModalOpen(false)}
      />
      </nav>
      {engage.modal}
    </>
  );
};

export default Navbar;
