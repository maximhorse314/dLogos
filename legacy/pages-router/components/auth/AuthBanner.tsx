import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { X as XIcon } from "lucide-react";
import { AuthenticationFlow } from "@/components/auth/AuthenticationFlow";
import { ClientOnly } from "@/components/common/ClientOnly";
import Image from "next/image";

interface AuthBannerProps {
  className?: string;
}

const BANNER_DISMISSED_KEY = "auth_banner_dismissed";

export function AuthBanner({ className = "" }: AuthBannerProps) {
  const [showAuthFlow, setShowAuthFlow] = useState(false);
  const [showMoreOptionsAuth, setShowMoreOptionsAuth] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    // Check if banner was previously dismissed in this session
    const dismissed = sessionStorage.getItem(BANNER_DISMISSED_KEY) === "true";
    setIsDismissed(dismissed);
  }, []);

  const handleDismiss = () => {
    setIsDismissed(true);
    sessionStorage.setItem(BANNER_DISMISSED_KEY, "true");
  };

  const handleSignInWithX = () => {
    setShowAuthFlow(true);
  };

  const handleMoreOptions = () => {
    setShowMoreOptionsAuth(true);
  };

  // Don't render if dismissed
  if (isDismissed) {
    return null;
  }

  return (
    <ClientOnly>
      <div className={`relative overflow-hidden bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 dark:from-blue-500 dark:via-purple-500 dark:to-pink-500 text-white shadow-xl border-b border-white/20 animate-gradient-x ${className}`} style={{ backgroundSize: "200% 200%" }}>
        {/* Animated background sparkles */}
        <div className="absolute inset-0 opacity-20">
          <div className="absolute top-2 left-[10%] w-1 h-1 bg-white rounded-full animate-pulse"></div>
          <div className="absolute top-4 left-[25%] w-0.5 h-0.5 bg-white rounded-full animate-ping"></div>
          <div className="absolute top-3 right-[15%] w-1 h-1 bg-white rounded-full animate-pulse delay-300"></div>
          <div className="absolute top-1 right-[35%] w-0.5 h-0.5 bg-white rounded-full animate-ping delay-500"></div>
        </div>
        <div className="relative max-w-7xl mx-auto px-4 py-3">
          {/* Desktop Layout */}
          <div className="hidden sm:flex items-center justify-between gap-4">
            {/* Content */}
            <div className="flex items-center gap-4 flex-1 min-w-0">
              {/* dLogos Logo and Message */}
              <div className="flex items-center gap-3 flex-1 min-w-0">
                {/* dLogos Logo */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  <div className="relative">
                    <Image
                      src="/dLogos_logo.svg"
                      alt="dLogos"
                      width={20}
                      height={20}
                      className="drop-shadow-lg"
                    />
                    <div className="absolute inset-0 bg-white/20 blur-sm rounded-full animate-pulse"></div>
                  </div>
                </div>

                {/* Desktop message */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white/90 font-medium">
                    Sign up for dLogos to save nominations, track your favorite podcasts, and build your profile.
                  </p>
                </div>
              </div>
            </div>

            {/* CTA Buttons */}
            <div className="flex items-center gap-2 flex-shrink-0">
              <Button
                onClick={handleSignInWithX}
                variant="secondary"
                size="sm"
                className="bg-white text-black hover:bg-white/90 hover:scale-105 transition-all duration-200 font-semibold px-6 py-2 flex items-center gap-2 shadow-lg hover:shadow-xl"
              >
                <svg
                  className="w-4 h-4 fill-black"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                Sign up with X
              </Button>

              <Button
                onClick={handleMoreOptions}
                variant="outline"
                size="sm"
                className="bg-transparent border-white/30 text-white hover:bg-white/10 hover:border-white/50 transition-all duration-200 font-medium px-4 py-2 flex items-center gap-2"
              >
                More options
              </Button>
            </div>

            {/* Dismiss Button */}
            <button
              onClick={handleDismiss}
              className="text-white/70 hover:text-white hover:bg-white/10 rounded-full transition-all duration-200 flex-shrink-0 p-2"
              aria-label="Dismiss banner"
            >
              <XIcon className="w-4 h-4" />
            </button>
          </div>

          {/* Mobile Layout */}
          <div className="sm:hidden">
            {/* Top row with dLogos logo, message, and dismiss button */}
            <div className="flex items-start justify-between gap-4 mb-3">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                {/* dLogos Logo */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  <div className="relative">
                    <Image
                      src="/dLogos_logo.svg"
                      alt="dLogos"
                      width={20}
                      height={20}
                      className="drop-shadow-lg"
                    />
                    <div className="absolute inset-0 bg-white/20 blur-sm rounded-full animate-pulse"></div>
                  </div>
                </div>

                {/* Mobile message - same as desktop */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white/90 font-medium">
                    Sign up for dLogos to save nominations, track your favorite podcasts, and build your profile.
                  </p>
                </div>
              </div>

              {/* Dismiss Button */}
              <button
                onClick={handleDismiss}
                className="text-white/70 hover:text-white hover:bg-white/10 rounded-full transition-all duration-200 flex-shrink-0 p-2"
                aria-label="Dismiss banner"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>

            {/* Bottom row with centered CTA buttons */}
            <div className="flex justify-center gap-2">
              <Button
                onClick={handleSignInWithX}
                variant="secondary"
                size="sm"
                className="bg-white text-black hover:bg-white/90 hover:scale-105 transition-all duration-200 font-semibold px-6 py-2 flex items-center gap-2 shadow-lg hover:shadow-xl"
              >
                <svg
                  className="w-4 h-4 fill-black"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                Sign up with X
              </Button>

              <Button
                onClick={handleMoreOptions}
                variant="outline"
                size="sm"
                className="bg-transparent border-white/30 text-white hover:bg-white/10 hover:border-white/50 transition-all duration-200 font-medium px-4 py-2 flex items-center gap-2"
              >
                More options
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* X Authentication Flow Modal */}
      <AuthenticationFlow
        open={showAuthFlow}
        onComplete={() => setShowAuthFlow(false)}
        trigger={<></>}
        dialogTitle="Log in or Sign Up"
        dialogDescription="Sign up for dLogos to save nominations, track your favorite podcasts, and build your profile."
      />

      {/* More Options Authentication Flow Modal */}
      <AuthenticationFlow
        open={showMoreOptionsAuth}
        onComplete={() => setShowMoreOptionsAuth(false)}
        trigger={<></>}
        dialogTitle="Sign up for dLogos"
        dialogDescription="Choose your preferred method to create an account and unlock all features."
      />

    </ClientOnly>
  );
}
