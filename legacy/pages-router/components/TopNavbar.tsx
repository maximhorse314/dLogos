import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useTheme } from "next-themes";
import { useFeatureFlagEnabled } from "posthog-js/react";
import {
  MoonIcon,
  SunIcon,
  ChevronDownIcon,
} from "@radix-ui/react-icons";
import { Search, Home, HelpCircle, Bell, Sparkles, TestTubeDiagonal, Settings } from "lucide-react";

// components
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "components/ui/dropdown-menu";
import { Button } from "components/ui/button";
import { Button as ButtonCustom } from "@/components/ui/atoms/button/Button";
import { Avatar, AvatarImage, AvatarFallback } from "components/ui/avatar";
import { FeedbackModal } from "@/components/FeedbackModal";
import { HelpModal } from "@/components/HelpModal";
import { SearchOverlay } from "@/components/SearchOverlay";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";

// hooks
import { useAuthState } from "hooks/useAuthState";
import { useLogout } from "hooks/useLogout";
import { clsx } from "clsx";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { setViewAsFan, VIEW_AS_FAN_COPY } from "@/lib/admin/viewAsFan";
import { profileUrl } from "@/lib/seo/profileUrl";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";
import { ClientOnly } from "@/components/common/ClientOnly";
import { ProfileChipSkeleton } from "@/components/ProfileChipSkeleton";
import NotificationBell from "@/components/notifications/NotificationBell";

// engage
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";

// Labels the primary purple CTA cycles through, one per minute, on a loop.
const CTA_LABELS = [
  "Start a Nomination",
  "Create an Episode",
  "Vote for a Guest",
] as const;

interface TopNavbarProps {
  isCollapsed: boolean;
  /**
   * Cookie-derived auth signal used to render the correct chrome (profile chip
   * vs "Get started") on first paint, before useAuthState reads localStorage.
   * AppShell forwards its own `authForShell` so this stays in sync after hydration.
   */
  initialAuthSignal?: boolean;
}

export function TopNavbar({ isCollapsed, initialAuthSignal = false }: TopNavbarProps) {
  const engage = useNominateFlow();
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [isAuthDialogOpen, setIsAuthDialogOpen] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [ctaLabelIndex, setCtaLabelIndex] = useState(0);
  const { pathname, push } = useRouter();
  const { userSignedIn, userInfo, isLoaded: authLoaded } = useAuthState();
  // Hidden while the admin views pages as a fan; the banner is the way back.
  const { isAdmin } = useIsAdmin();
  const { theme, setTheme } = useTheme();
  const logout = useLogout();
  const pledgingUi = usePledgingUiEnabled();

  // next-themes only knows the real theme after mount (it lives in localStorage);
  // during SSR `theme` is undefined so the toggle rendered Moon while the client's
  // first render picked Sun for dark users -> SVG `d` hydration mismatch on every
  // page (Sentry "Hydration Error"). Branch on the theme only once mounted.
  const [themeReady, setThemeReady] = useState(false);
  useEffect(() => {
    setThemeReady(true);
  }, []);

  // Authoritative "is this user signed in?" for the auth chrome. SSR uses the
  // cookie-derived initialAuthSignal so the first paint matches whichever variant
  // the user will end up seeing; once useAuthState has read localStorage we
  // switch to the live value.
  const showSignedInChrome = authLoaded ? userSignedIn : initialAuthSignal;

  // The house icon goes to /explore (Brian, 2026-09-26). `/` signed in is the fan home, which
  // the sidebar's Activity item still reaches.
  const homeLink = "/explore";

  // Cycle the primary CTA label every 60s so the button surfaces the different
  // actions the engage modal supports (nominate / create / vote).
  useEffect(() => {
    const id = setInterval(() => {
      setCtaLabelIndex((i) => (i + 1) % CTA_LABELS.length);
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  const prototypeFlagValue = useFeatureFlagEnabled("prototype-features");
  
  // Only apply feature flag in production
  const [isProduction, setIsProduction] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);
  const prototypeFeaturesEnabled = isProduction ? prototypeFlagValue : true;

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsMac(navigator.platform.toUpperCase().indexOf("MAC") >= 0);
    }
  }, []);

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

  const handleHomeClick = () => {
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

  return (
    <div className="fixed top-0 left-0 right-0 h-14 flex items-center z-40">
      {/* Sidebar placeholder - maintains layout, matches sidebar width */}
      <div className={clsx(
        "flex-shrink-0 md:block hidden transition-all duration-150 h-full bg-white dark:bg-[#0e0b16] border-r border-gray-200 dark:border-[#251d3a]",
        isCollapsed ? "w-16" : "w-64"
      )} />
      
      {/* Main navbar content with border. Home + Search live on the left;
          the right section uses `ml-auto` so its growth (Admin dropdown for
          dLogos users, profile-chip skeleton vs Log-in button) does not
          shift the left-anchored Home + Search bar. */}
      <div className="flex-1 h-full bg-white dark:bg-[#0e0b16] border-b border-gray-200 dark:border-[#251d3a] flex items-center px-4">
        {/* Left section — Home + Search, anchored on the left with a small
            offset so it sits a bit inboard from the sidebar edge. */}
        <div className="flex items-center gap-4 ml-16">
          <button
            onClick={handleHomeClick}
            className="p-1.5 hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors"
            title="Go to Explore"
            aria-label="Go to Explore"
          >
            <Home className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
          </button>

          {/* Search bar */}
          <button
            onClick={() => setIsSearchModalOpen(true)}
            className="w-[450px] max-w-[450px] min-w-[280px] h-10 flex items-center gap-3 px-4 py-2.5 rounded-lg border border-gray-300 dark:border-[#3a3152] bg-gray-50 dark:bg-[#0e0b16] hover:border-gray-400 dark:hover:border-[#635a6e] transition-colors text-left"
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

        {/* Right section — pushed to the right edge with ml-auto. */}
        <div className="ml-auto flex items-center gap-2 flex-shrink-0">
          {/* Admin Dropdown - Only show for dLogos users */}
          <ClientOnly>
            {userSignedIn && isAdmin && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="font-medium text-gray-600 dark:text-[#a89dba] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a] gap-1"
                  >
                    <Settings className="w-4 h-4" />
                    Admin
                    <ChevronDownIcon className="w-3 h-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-48 bg-white dark:bg-[#0e0b16] border-gray-200 dark:border-[#251d3a]">
                  <DropdownMenuItem asChild>
                    <Link href="/admin" className="hover:bg-gray-100 dark:hover:bg-[#251d3a] cursor-pointer">
                      Dashboard
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setViewAsFan(true)}
                    className="hover:bg-gray-100 dark:hover:bg-[#251d3a] cursor-pointer"
                  >
                    {VIEW_AS_FAN_COPY.enter}
                  </DropdownMenuItem>
                  {prototypeFeaturesEnabled && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href="/prototypes" className="hover:bg-gray-100 dark:hover:bg-[#251d3a] cursor-pointer">
                          Prototypes
                        </Link>
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </ClientOnly>


          {/* Start a Campaign — opens the engage modal with deferred auth so
              the user can pick a guest + podcast and draft a comment before
              the deep AuthenticationDialog surfaces on submit */}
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
            {CTA_LABELS[ctaLabelIndex]}
          </ButtonCustom>

              {/* Feedback Pill */}
              <Button 
            variant="ghost"
            size="sm"
            onClick={() => setIsFeedbackModalOpen(true)}
            className="font-medium text-gray-600 dark:text-[#a89dba] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a]"
          >
            Feedback
          </Button>


      

          {/* Action Pills Group */}
          <div className="flex items-center bg-gray-100 dark:bg-[#251d3a] rounded-full p-0.5">
            {/* Help */}
            <button 
              onClick={() => setIsHelpModalOpen(true)}
              className="p-1.5 hover:bg-gray-200 dark:hover:bg-[#3a3152] rounded-full transition-colors"
              title="Get help"
            >
              <HelpCircle className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
            </button>



            {/* Theme Toggle */}
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="p-1.5 hover:bg-gray-200 dark:hover:bg-[#3a3152] rounded-full transition-colors"
              title="Toggle theme"
            >
              {themeReady && theme === "dark" ? (
                <SunIcon className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
              ) : (
                <MoonIcon className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
              )}
            </button>

            {/* Notifications bell — sized to match the pill group buttons */}
            <ClientOnly>
              <NotificationBell variant="pill" />
            </ClientOnly>
          </div>

          {/* Profile Avatar or Sign In — auth chrome is decided from the
              cookie-derived initialAuthSignal on SSR so first paint matches
              the eventual state. Once useAuthState resolves we render the
              real profile chip (or keep the Get-started button). */}
          {showSignedInChrome ? (
            userInfo ? (
              <DropdownMenu open={isProfileMenuOpen} onOpenChange={setIsProfileMenuOpen}>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center gap-2 p-1 pr-3 hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-full transition-colors">
                    <Avatar className="w-8 h-8">
                      <AvatarImage src={userInfo.image_url || undefined} alt={userInfo.first_name || "User"} />
                      <AvatarFallback>
                        {userInfo.first_name?.[0]?.toUpperCase() || userInfo.email?.[0]?.toUpperCase() || "U"}
                      </AvatarFallback>
                    </Avatar>
                    <ChevronDownIcon className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64 bg-white dark:bg-[#0e0b16] border-gray-200 dark:border-[#251d3a]">
                  <div className="p-4 border-b border-gray-200 dark:border-[#3a3152]">
                    <p className="font-medium text-gray-700 dark:text-[#a89dba]">
                      {userInfo.first_name && userInfo.last_name
                        ? `${userInfo.first_name} ${userInfo.last_name}`
                        : userInfo.first_name || userInfo.email}
                    </p>
                    <Link
                      href={profileUrl(userInfo.username)}
                      className="text-sm text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba] transition-colors"
                      onClick={() => setIsProfileMenuOpen(false)}
                    >
                      View profile
                    </Link>
                  </div>
                  <div className="p-2">
                    {/* The one door to /pledges in the app chrome. It follows the
                        pledging UI gate, or production would carry a menu item that
                        redirects straight back to the page it was opened from. */}
                    {pledgingUi && (
                      <DropdownMenuItem asChild>
                        <Link href="/pledges" className="hover:bg-gray-100 dark:hover:bg-[#251d3a] cursor-pointer">My pledges</Link>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem asChild>
                      <Link href={`/profiles/${userInfo.username}/edit`} className="hover:bg-gray-100 dark:hover:bg-[#251d3a] cursor-pointer">Settings</Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={async () => {
                        setIsProfileMenuOpen(false);
                        await logout();
                      }}
                      className="hover:bg-gray-100 dark:hover:bg-[#251d3a] cursor-pointer"
                    >
                      Sign out
                    </DropdownMenuItem>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <ProfileChipSkeleton />
            )
          ) : (
            <div className="flex items-center gap-2 ml-2">
              <Button
                onClick={() => setIsAuthDialogOpen(true)}
                variant="ghost"
                size="sm"
                className="font-medium text-gray-600 dark:text-[#a89dba] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a]"
              >
                Log in
              </Button>
            </div>
          )}
        </div>
      </div>
      
      {/* Feedback Modal */}
      <FeedbackModal 
        isOpen={isFeedbackModalOpen} 
        onClose={() => setIsFeedbackModalOpen(false)} 
      />

      {/* Help Modal */}
      <HelpModal 
        isOpen={isHelpModalOpen} 
        onClose={() => setIsHelpModalOpen(false)} 
      />

      {/* Search Overlay */}
      <SearchOverlay
        isOpen={isSearchModalOpen}
        onClose={() => setIsSearchModalOpen(false)}
      />

      {/* Authentication Dialog (triggered from "Get started") */}
      <AuthenticationDialog
        open={isAuthDialogOpen}
        onOpenChange={setIsAuthDialogOpen}
        onComplete={() => setIsAuthDialogOpen(false)}
        allowEditEmail
      />
      {engage.modal}
    </div>
  );
}
