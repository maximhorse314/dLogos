import { useState, useEffect } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useFeatureFlagEnabled } from "posthog-js/react";
import {
  ExternalLinkIcon,
  HamburgerMenuIcon,
  RocketIcon,
  PersonIcon,
  DotsHorizontalIcon,
  ExitIcon,
  MoonIcon,
  SunIcon,
  CheckIcon,
  FaceIcon,
  ArrowTopRightIcon,
  EnvelopeClosedIcon,
  ChevronDownIcon,
  CopyIcon,
} from "@radix-ui/react-icons";

// components
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "components/ui/sheet";
import { Button } from "components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "components/ui/avatar";
import { Separator } from "components/ui/separator";
import { AuthenticationFlow } from "@/components/auth/AuthenticationFlow";

// hooks
import { useAuthState } from "hooks/useAuthState";
import { useLogout } from "hooks/useLogout";
import { dispatchAuthStateChange } from "@/utils/authEvents";
import { formatAddress } from "@/utils/utils";
import { DISCORD_INVITE_URL } from "@/constants/community";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { profileUrl } from "@/lib/seo/profileUrl";
import { HeartIcon, TestTubeDiagonal, Settings, Compass, Activity, BarChart3 } from "lucide-react";

interface MobileMenuProps {
  petitionLink: string;
  hideAuthButton?: boolean;
  /** Render the trigger as a plain hamburger, with no avatar pill (see below). */
  bareTrigger?: boolean;
}

export function MobileMenu({ petitionLink, hideAuthButton = false, bareTrigger = false }: MobileMenuProps) {
  const [open, setOpen] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const { setTheme, theme } = useTheme();
  const { userSignedIn, userInfo } = useAuthState();
  const logout = useLogout();
  const petitionFlagValue = useFeatureFlagEnabled("petition-features");
  const prototypeFlagValue = useFeatureFlagEnabled("prototype-features");

  // Only apply feature flag in production
  const [isProduction, setIsProduction] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);
  const petitionFeaturesEnabled = isProduction ? petitionFlagValue : true;
  const prototypeFeaturesEnabled = isProduction ? prototypeFlagValue : true;

  const handleLinkClick = () => {
    setOpen(false);
  };

  const handleSignOut = async () => {
    await logout();
    setOpen(false);
  };

  const handleAuthSuccess = () => {
    // Force the auth state to change
    dispatchAuthStateChange(true);
    setOpen(false);
  };

  // Determine display information based on user type
  const getDisplayInfo = () => {
    if (!userSignedIn || !userInfo) {
      return {
        displayName: "Guest",
        initials: "G",
        avatarUrl: null,
        walletAddress: null
      };
    }

    // Get wallet address from userInfo if available (could be stored as wallet_address, address, or from dynamic_user_id)
    const userWalletAddress = (userInfo as any)?.wallet_address;

    // Priority 1: First and last name from userInfo
    if (userInfo?.first_name && userInfo?.last_name) {
      return {
        displayName: `${userInfo.first_name} ${userInfo.last_name}`,
        initials: `${userInfo.first_name[0]}${userInfo.last_name[0]}`.toUpperCase(),
        avatarUrl: userInfo.image_url,
        walletAddress: userWalletAddress
      };
    }

    // Priority 2: Email
    if (userInfo?.email) {
      const emailUser = userInfo.email.split("@")[0];
      return {
        displayName: emailUser,
        initials: emailUser.slice(0, 2).toUpperCase(),
        avatarUrl: userInfo?.image_url,
        walletAddress: userWalletAddress
      };
    }

    // Priority 3: Wallet user with address
    if (userWalletAddress) {
      const shortAddress = formatAddress(userWalletAddress);
      return {
        displayName: shortAddress,
        initials: shortAddress.slice(0, 2).toUpperCase(),
        avatarUrl: userInfo?.image_url || `https://cdn.stamp.fyi/avatar/${userWalletAddress}`,
        walletAddress: userWalletAddress
      };
    }

    // Final fallback
    return {
      displayName: "User",
      initials: "U",
      avatarUrl: userInfo?.image_url,
      walletAddress: userWalletAddress
    };
  };

  const { displayName, initials, avatarUrl, walletAddress } = getDisplayInfo();
  
  // Check if user is dLogos admin
  const { isAdmin: isDLogosUser } = useIsAdmin();

  // Debug logging
  useEffect(() => {
    if (userSignedIn && userInfo) {
      console.log("MobileMenu - User Info:", {
        userInfo,
        avatarUrl,
        imageUrl: userInfo?.image_url,
        displayName,
        initials
      });
    }
  }, [userSignedIn, userInfo, avatarUrl, displayName, initials]);

  return (
    <div className="flex items-center space-x-2">
      {!hideAuthButton && (
        <AuthenticationFlow
          onComplete={handleAuthSuccess}
          dialogTitle="Log in or sign up"
          dialogDescription="Continue with X or email to get started"
        />
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          {/* `bare` is the mobile bar's trigger: a plain hamburger that sits at
              the far LEFT, matching the signed-out landing. The avatar moved out
              of this pill to the far right of the bar, so the two bars differ
              only by what sits on the right (avatar vs the CTA). */}
          {bareTrigger || !userSignedIn ? (
            <Button variant="ghost" className="p-2 h-auto" aria-label="Menu">
              <HamburgerMenuIcon className="h-5 w-5" />
            </Button>
          ) : (
            <Button variant="ghost" className="flex items-center space-x-2 p-2 h-auto border border-border/40 rounded-lg">
              <HamburgerMenuIcon className="h-5 w-5 md:hidden" />
              <Avatar className="h-8 w-8">
                <AvatarImage src={avatarUrl || undefined} alt={displayName} />
                <AvatarFallback className="text-xs font-medium">
                  {initials}
                </AvatarFallback>
              </Avatar>

              <ChevronDownIcon className="h-4 w-4 hidden lg:block text-muted-foreground" />
            </Button>
          )}
        </SheetTrigger>
        {/* Opens from the left, matching the signed-out landing's sheet — the
            two mobile menus should not slide in from opposite sides. */}
        <SheetContent side="left" className="w-full p-0">
          <div className="flex flex-col h-full">
            {/* Header */}
            <SheetHeader className="p-6 border-b">
              {userSignedIn ? (
                <div className="flex items-center space-x-3">
                  <Avatar className="h-12 w-12">
                    <AvatarImage src={avatarUrl || undefined} alt="User Avatar" />
                    <AvatarFallback className="text-lg font-medium">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="text-left">
                    <SheetTitle className="text-sm font-medium">
                      Signed in as
                    </SheetTitle>
                    <p className="text-lg font-semibold">
                      {displayName}
                    </p>
                    {walletAddress && (
                      <button
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(walletAddress);
                            setCopiedAddress(true);
                            setTimeout(() => setCopiedAddress(false), 2000);
                            console.log("Address copied to clipboard");
                          } catch (err) {
                            console.error("Failed to copy address:", err);
                          }
                        }}
                        className="text-sm text-muted-foreground font-mono hover:text-foreground transition-colors duration-200 flex items-center gap-1 group"
                        title="Click to copy address"
                      >
                        {copiedAddress ? "Copied!" : formatAddress(walletAddress)}
                        <CopyIcon className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity duration-200" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <SheetTitle className="text-left">Menu</SheetTitle>
              )}
            </SheetHeader>

            {/* Navigation Items */}
            <div className="flex-1 py-6 overflow-y-auto custom-scrollbar">
              <nav className="space-y-1 px-3">
                {/* Admin Link - Only show for dLogos users */}
                {userSignedIn && isDLogosUser && (
                  <Link href="/admin" onClick={handleLinkClick}>
                    <Button
                      variant="ghost"
                      className="w-full justify-start h-12 text-left text-lg"
                    >
                      <Settings className="mr-3 h-5 w-5" />
                      Admin
                    </Button>
                  </Link>
                )}

                {/* User Actions (only for signed in users) */}
                {userSignedIn && (
                  <Link href={profileUrl(userInfo?.username)} onClick={handleLinkClick}>
                    <Button variant="ghost" className="w-full justify-start h-12 text-left text-lg">
                      <PersonIcon className="mr-3 h-5 w-5" />
                      Profile
                    </Button>
                  </Link>
                )}

                {/* Main navigation, in the LeftSidebar's order and with its
                    destinations — the sidebar is the canonical signed-in nav,
                    and this menu is its mobile counterpart. */}
                <Link href="/explore" onClick={handleLinkClick}>
                  <Button
                    variant="ghost"
                    className="w-full justify-start h-12 text-left text-lg"
                  >
                    <Compass className="mr-3 h-5 w-5" />
                    Explore
                  </Button>
                </Link>

                <Link href="/podcasts" onClick={handleLinkClick}>
                  <Button
                    variant="ghost"
                    className="w-full justify-start h-12 text-left text-lg"
                  >
                    <HeartIcon className="mr-3 h-5 w-5" />
                    Podcasts
                  </Button>
                </Link>

                {/* Petitions disabled
                {petitionFeaturesEnabled && (
                  <Link href={petitionLink} onClick={handleLinkClick}>
                    <Button
                      variant="ghost"
                      className="w-full justify-start h-12 text-left text-lg"
                    >
                      <RocketIcon className="mr-3 h-5 w-5" />
                      Start a Petition
                    </Button>
                  </Link>
                )}
                */}

                <Link href="/speakers" onClick={handleLinkClick}>
                  <Button
                    variant="ghost"
                    className="w-full justify-start h-12 text-left text-lg"
                  >
                    <PersonIcon className="mr-3 h-5 w-5" />
                    Speakers
                  </Button>
                </Link>

                {/* "/" is the fan dashboard once you are signed in, which is
                    what the sidebar calls Activity. It used to be labelled
                    Explore here, pointing at a page that has since moved. */}
                <Link href="/" onClick={handleLinkClick}>
                  <Button
                    variant="ghost"
                    className="w-full justify-start h-12 text-left text-lg"
                  >
                    <Activity className="mr-3 h-5 w-5" />
                    My Activity
                  </Button>
                </Link>

                <Link href="/polls" onClick={handleLinkClick}>
                  <Button
                    variant="ghost"
                    className="w-full justify-start h-12 text-left text-lg"
                  >
                    <BarChart3 className="mr-3 h-5 w-5" />
                    Polls
                  </Button>
                </Link>

                {prototypeFeaturesEnabled && (
                  <Link href="/prototypes" onClick={handleLinkClick}>
                    <Button
                      variant="ghost"
                      className="w-full justify-start h-12 text-left text-lg"
                    >
                      <TestTubeDiagonal className="mr-3 h-5 w-5" />
                      View Prototypes
                    </Button>
                  </Link>
                )}

                <Separator className="my-4" />

                {/* Theme Selection */}
                <div className="px-3 py-2">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Theme
                  </h3>
                </div>

                {userSignedIn ? (
                  <div className="space-y-1">
                    <Button
                      variant="ghost"
                      className="w-full justify-start h-12 text-left text-lg"
                      onClick={() => setTheme("light")}
                    >
                      <SunIcon className="mr-3 h-5 w-5" />
                      Light Mode
                      {theme === "light" && <CheckIcon className="ml-auto h-4 w-4" />}
                    </Button>
                    <Button
                      variant="ghost"
                      className="w-full justify-start h-12 text-left text-lg"
                      onClick={() => setTheme("dark")}
                    >
                      <MoonIcon className="mr-3 h-5 w-5" />
                      Dark Mode
                      {theme === "dark" && <CheckIcon className="ml-auto h-4 w-4" />}
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    className="w-full justify-start h-12 text-left text-lg"
                    onClick={() => setTheme(theme === "light" ? "dark" : "light")}
                  >
                    {theme === "dark" ? (
                      <MoonIcon className="mr-3 h-5 w-5" />
                    ) : (
                      <SunIcon className="mr-3 h-5 w-5" />
                    )}
                    Switch to {theme === "light" ? "Dark" : "Light"} Mode
                  </Button>
                )}

                <Separator className="my-4" />

                {/* Learn More Section */}
                <div className="px-3 py-2">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Learn More
                  </h3>
                </div>

                <Link href="https://dlogos.xyz/home" target="_blank" rel="noopener noreferrer" onClick={handleLinkClick}>
                  <Button variant="ghost" className="w-full justify-start h-12 text-left text-lg">
                    <ArrowTopRightIcon className="mr-3 h-5 w-5" />
                    Website
                    <ExternalLinkIcon className="ml-auto h-4 w-4" />
                  </Button>
                </Link>

                <Separator className="my-4" />

                {/* Community Section */}
                <div className="px-3 py-2">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Community
                  </h3>
                </div>

                <Link href={userSignedIn ? "https://twitter.com/dlogos_xyz" : "https://twitter.com/dlogosxyz"} target="_blank" rel="noopener noreferrer" onClick={handleLinkClick}>
                  <Button variant="ghost" className="w-full justify-start h-12 text-left text-lg">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg" className="mr-3 h-5 w-5">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                    X
                    <ExternalLinkIcon className="ml-auto h-4 w-4" />
                  </Button>
                </Link>

                <Link href={DISCORD_INVITE_URL} target="_blank" rel="noopener noreferrer" onClick={handleLinkClick}>
                  <Button variant="ghost" className="w-full justify-start h-12 text-left text-lg">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg" className="mr-3 h-5 w-5">
                      <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
                    </svg>
                    Discord
                    <ExternalLinkIcon className="ml-auto h-4 w-4" />
                  </Button>
                </Link>

                <Separator className="my-4" />

                {/* Legal Section */}
                <div className="px-3 py-2">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Legal
                  </h3>
                </div>

                <Link href="/privacy" onClick={handleLinkClick}>
                  <Button variant="ghost" className="w-full justify-start h-12 text-left text-lg">
                    <DotsHorizontalIcon className="mr-3 h-5 w-5" />
                    Privacy Policy
                  </Button>
                </Link>

                <Link href="/terms" onClick={handleLinkClick}>
                  <Button variant="ghost" className="w-full justify-start h-12 text-left text-lg">
                    <DotsHorizontalIcon className="mr-3 h-5 w-5" />
                    Terms of Service
                  </Button>
                </Link>

                <Separator className="my-4" />

                {/* Contact Section */}
                <div className="px-3 py-2">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Contact
                  </h3>
                </div>

                <Link href="mailto:team@dlogos.xyz" onClick={handleLinkClick}>
                  <Button variant="ghost" className="w-full justify-start h-12 text-left text-lg">
                    <EnvelopeClosedIcon className="mr-3 h-5 w-5" />
                    Email Us
                    <ExternalLinkIcon className="ml-auto h-4 w-4" />
                  </Button>
                </Link>
              </nav>
            </div>

            {/* Footer with sign out (only for signed in users) */}
            {userSignedIn && (
              <div className="border-t p-3 flex-shrink-0">
                <Button
                  variant="ghost"
                  className="w-full justify-start h-12 text-left text-lg"
                  onClick={handleSignOut}
                >
                  <ExitIcon className="mr-3 h-5 w-5" />
                  Sign out
                </Button>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
} 
