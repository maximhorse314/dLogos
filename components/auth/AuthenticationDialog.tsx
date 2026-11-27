import { useState, useEffect } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useAuthState } from "@/hooks/useAuthState";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OtpInput } from "@/components/ui/otp-input";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Text } from "@/components/ui/atoms/typography/Text";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { useOtpVerification } from "@/hooks/useOtpVerification";
import { useTwitter } from "@/hooks/useTwitter";
import { useGoogle } from "@/hooks/useGoogle";
import { ReloadIcon, StarFilledIcon, InfoCircledIcon } from "@radix-ui/react-icons";
import { getHighResTwitterAvatar, generateDisplayName } from "@/utils/utils";
import { getLastSignInMethod, type SignInMethod } from "@/utils/auth/lastSignInMethod";
import { triggerOnboardingForNewUser } from "@/components/auth/triggerOnboarding";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";
import { SupportersAvatarStack, Supporter } from "@/components/ui/molecules/supporters-avatar-stack";

interface AuthenticationDialogProps {
  open: boolean;
  onComplete: (result?: any) => void;
  email?: string;
  onOpenChange?: (open: boolean) => void;
  allowEditEmail?: boolean;
  title?: string;
  description?: string;
  selectedSpeaker?: UserIdentity | null;
  selectedPodcast?: Podcast | null;
  /** Supporters who have voted for this pairing */
  supporters?: Supporter[];
  /** Total count of supporters */
  supportersCount?: number;
  /**
   * Runs synchronously right before an X/Google redirect leaves the page.
   * OAuth is a full-page round trip, so a caller with in-memory state to
   * survive it (the nominate flow persists its pair + comment here) gets one
   * last moment on this side. Email OTP never fires it — that flow stays
   * on-page.
   */
  onBeforeOAuthRedirect?: () => void;
  /**
   * Runs when the X/Google call ITSELF rejects — a provider error, a network
   * failure — before the browser ever actually navigated away. The redirect
   * never happened, so anything `onBeforeOAuthRedirect` just wrote has
   * nothing left to survive: the fan is still on this page, and leaving that
   * state live for its full window (the nominate flow's pending record is a
   * 10-minute one) risks it resurfacing later against something unrelated.
   */
  onOAuthRedirectFailed?: () => void;
}

export function AuthenticationDialog({
  open,
  onComplete,
  email: propEmail,
  onOpenChange,
  allowEditEmail = false,
  title,
  description,
  selectedSpeaker,
  selectedPodcast,
  supporters,
  supportersCount,
  onBeforeOAuthRedirect,
  onOAuthRedirectFailed,
}: AuthenticationDialogProps) {
  const router = useRouter();
  const { userInfo, isLoaded } = useAuthState();
  const { linkTwitter, isLoading: twitterLoading } = useTwitter();
  const { signInWithGoogle, isLoading: googleLoading } = useGoogle();

  const [email, setEmail] = useState("");
  /*
   * Editable unless a caller PREFILLED an email and asked for it to be fixed.
   * The old default disabled the field even when it was empty, which is a
   * form nobody can use (the review's "email field is disabled for some
   * reason").
   */
  const emailEditable = allowEditEmail || !propEmail;
  const [isOpen, setIsOpen] = useState(open);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  // Which way they signed in last time, so the sheet can point at it. Read on
  // open rather than during render: the answer lives in localStorage, and
  // several surfaces that mount this dialog are prerendered (g116).
  const [lastMethod, setLastMethod] = useState<SignInMethod | null>(null);
  useEffect(() => {
    if (open) setLastMethod(getLastSignInMethod());
  }, [open]);

  // Initialize email from props or user info
  useEffect(() => {
    if (propEmail) {
      setEmail(propEmail);
    } else {
      if (isLoaded && userInfo?.email) {
        setEmail(userInfo.email);
      }
    }
  }, [propEmail, isLoaded, userInfo]);

  // Update open state from props
  useEffect(() => {
    setIsOpen(open);
  }, [open]);

  // Check if mobile on mount and window resize
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768); // md breakpoint
    };
    
    checkMobile();
    window.addEventListener("resize", checkMobile);
    
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const {
    isLoading,
    error: otpError,
    showOtpInput,
    requestOtp,
    verifyOtp,
    resetOtpState,
    setError
  } = useOtpVerification({
    email,
    onSuccess: (result) => {
      setIsOpen(false);
      // Email OTP has no callback page to set ?auth= the way X/Google do, so
      // every mount site inherits the onboarding trigger from here instead
      // of each of the ~36 callers having to remember to do it (QA-01).
      if (result?.isNewUser) triggerOnboardingForNewUser(router);
      onComplete(result);
    },
  });

  const error = localError || otpError;

  useEffect(() => {
    if (!isOpen) {
      resetOtpState();
      setLocalError(null);
    }
  }, [isOpen, resetOtpState]);

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    if (onOpenChange) onOpenChange(open);
    if (!open) resetOtpState();
  };

  const handleEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (email) requestOtp();
  };

  const handleTwitterSignIn = async () => {
    setLocalError(null);
    onBeforeOAuthRedirect?.();
    try {
      /*
       * `linkTwitter` catches internally and toasts (it never rejects on a
       * real OAuth failure) — the CORRECTED bug from round 2's review: the
       * catch block below was dead code, so `onOAuthRedirectFailed` never
       * fired against the real hook, only a mock built to reject. The
       * boolean return is the actual signal: false means the redirect never
       * left the page, so whatever `onBeforeOAuthRedirect` just wrote has
       * nothing to survive.
       */
      const ok = await linkTwitter({
        redirectCallback: "signin-with-x-callback",
      });
      if (!ok) {
        setLocalError("Twitter authentication failed");
        onOAuthRedirectFailed?.();
      }
    } catch (err) {
      // Defensive only: the hook above is not expected to throw (it catches
      // internally), but if it somehow does, treat it the same way.
      const errorMessage = err instanceof Error ? err.message : "Twitter authentication failed";
      setLocalError(errorMessage);
      onOAuthRedirectFailed?.();
    }
  };

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    onBeforeOAuthRedirect?.();
    try {
      // See handleTwitterSignIn — the boolean return, not a catch, is the
      // real failure signal against the actual hook.
      const ok = await signInWithGoogle();
      if (!ok) {
        setLocalError("Google authentication failed");
        onOAuthRedirectFailed?.();
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Google authentication failed";
      setLocalError(errorMessage);
      onOAuthRedirectFailed?.();
    }
  };

  // const handleMetamaskConnect = async () => {
  //   setLocalError(null);
  //   setIsProcessing(true);
  //   try {
  //     // Check if MetaMask is installed
  //     if (typeof window.ethereum === 'undefined') {
  //       throw new Error('MetaMask is not installed. Please install MetaMask to continue.');
  //     }

  //     // Check if it's actually MetaMask
  //     if (!window.ethereum.isMetaMask) {
  //       throw new Error('Please use MetaMask wallet to continue.');
  //     }

  //     // Request account access
  //     const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });

  //     if (accounts.length > 0) {
  //       console.log(`--Connected wallet address: ${accounts[0]}`);

  //       // console.log(`--authenticated`, authenticated);

  //       // privy
  //       // login({
  //       //   loginMethods: ['wallet'],
  //       //   walletChainType: 'ethereum-and-solana',
  //       //   disableSignup: false,
  //       // });

  //       // Authenticate with Dynamic
  //       try {
  //         await selectWalletOption("metamask");
  //         // Successfully connected and authenticated
  //         setIsOpen(false);
  //         onComplete({ address: accounts[0] });
  //       } catch (authError) {
  //         throw new Error('Failed to authenticate with Dynamic: ' + (authError instanceof Error ? authError.message : 'Unknown error'));
  //       }
  //     }
  //   } catch (err) {
  //     const errorMessage = err instanceof Error ? err.message : "MetaMask connection failed";
  //     setLocalError(errorMessage);
  //     console.error(`MetaMask error: ${errorMessage}`);
  //   } finally {
  //     setIsProcessing(false);
  //   }
  // };


  /** Marks the control they used last time. Sits INSIDE the button so it is
   *  part of its accessible name, and takes its tint from currentColor so it
   *  works on the violet primary and the muted secondary without a variant. */
  const lastUsedChip = (method: SignInMethod) =>
    lastMethod === method ? (
      <span
        className="rounded-full px-[7px] py-[2px] text-[11.5px] font-medium"
        style={{ background: "color-mix(in srgb, currentColor 16%, transparent)" }}
      >
        Last used
      </span>
    ) : null;

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      {/* z-[110] so the dialog clears the engage modal (z-[100]) when opened
          from inside it (entry gate / deferred-auth submit + skip). Matches
          QuickAuthDialog. Harmless in standalone contexts — nothing else
          renders between z-50 and z-[110]. */}
      {/* The landing's sign-in sheet in the app's own tokens: paper surface,
          20px radius, Author display. Not the landing's stylesheet — that is a
          prototype directory, and the app palette already resolves to delphi
          since the token repaint, so bg-background IS the paper. */}
      {/* sm:rounded-[20px] as well as the base: the primitive sets
          `sm:rounded-lg`, and twMerge keeps a modifier'd class alongside an
          unmodified one, so the media-query rule would win above 640px. */}
      <DialogContent
        className="sm:max-w-md animate-in fade-in-0 zoom-in-95 duration-300 z-[110] rounded-[20px] sm:rounded-[20px] p-8"
        // Code step: an outside tap must not discard the pending code.
        onInteractOutside={(e) => {
          if (showOtpInput) e.preventDefault();
        }}
      >
        <DialogHeader className="space-y-2">
          <DialogTitle className="font-author text-[27px] font-medium leading-tight tracking-[-0.02em]">
            {title}
          </DialogTitle>
          <DialogDescription className="text-base leading-relaxed">
            {description}
          </DialogDescription>
        </DialogHeader>

        {/* Show selected speaker/podcast pairing if both exist */}
        {selectedSpeaker && selectedPodcast && (
          <div className="my-4 p-4 bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800">
            <div className="flex justify-center gap-4">
              {/* Speaker - Gold ring per design system */}
              <div className="flex flex-col items-center gap-2 flex-1 max-w-[140px]">
                <div className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] rounded-full flex-shrink-0">
                  <div className="bg-white dark:bg-gray-950 p-[2px] rounded-full">
                    <Avatar className="w-14 h-14">
                      <AvatarImage
                        src={getHighResTwitterAvatar(selectedSpeaker.image_url || "") || undefined}
                        alt={generateDisplayName(selectedSpeaker)}
                      />
                      <AvatarFallback className="bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-dld-goldInk text-lg">
                        {generateDisplayName(selectedSpeaker)?.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                  </div>
                </div>
                <Text variant="bodyS" className="text-gray-900 dark:text-white font-semibold text-center leading-tight">
                  {generateDisplayName(selectedSpeaker)}
                </Text>
              </div>

              {/* Arrow - centered with icons using mt to align with icon center */}
              <div className="flex-shrink-0 mt-6">
                <BlinkerArrow size="sm" duration={3000} direction="right" />
              </div>

              {/* Podcast - Purple gradient border per design system */}
              <div className="flex flex-col items-center gap-2 flex-1 max-w-[140px]">
                <div className="rounded-xl p-[2px] flex-shrink-0" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
                  <div className="rounded-[10px] p-[3px] bg-white dark:bg-[#0e0b16]">
                    {selectedPodcast.image_url ? (
                      <Image
                        src={selectedPodcast.image_url}
                        alt={selectedPodcast.name}
                        width={56}
                        height={56}
                        className="w-14 h-14 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-lg bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-lg font-semibold text-gray-500 dark:text-gray-400">
                        {selectedPodcast.name?.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                </div>
                <Text variant="bodyS" className="text-gray-900 dark:text-white font-semibold text-center leading-tight">
                  {selectedPodcast.name}
                </Text>
              </div>
            </div>

            {/* Supporters who have voted for this pairing */}
            {supporters && supporters.length > 0 && supportersCount && supportersCount > 0 && (
              <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
                <SupportersAvatarStack
                  supporters={supporters}
                  totalCount={supportersCount}
                  size="xs"
                  description={`${supportersCount} ${supportersCount === 1 ? "person has" : "people have"} voted for this`}
                />
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="bg-destructive/10 text-destructive text-sm p-3 rounded-md">
            {error}
          </div>
        )}

        {!showOtpInput ? (
          <div className="space-y-3 mt-2">
            {/*
             * The home page's composition (review direction 2026-08-11):
             * email FIRST and editable, then the OAuth pair as neutral
             * secondaries with Google above X. The "Recommended" line and its
             * tooltip are gone — the Last-used chip is the only
             * recommendation signal, and it marks whichever method this
             * person actually used last, which is a fact rather than a
             * nudge.
             */}
            <form onSubmit={handleEmailSubmit} className="space-y-2">
              <div className="space-y-2">
                <Label htmlFor="verify-email" className="text-[13px] font-medium">
                  Email address
                </Label>
                <Input
                  id="verify-email"
                  type="email"
                  value={email}
                  onChange={emailEditable ? (e) => setEmail(e.target.value) : undefined}
                  disabled={!emailEditable || isLoading}
                  className={`h-12 rounded-xl focus-visible:ring-dld-violet ${!emailEditable ? "bg-muted" : ""}`}
                  placeholder="Your email address"
                  required
                />
              </div>

              <div
                className={`transition-all duration-300 ease-in-out overflow-hidden ${
                  email
                    ? "max-h-20 opacity-100 transform translate-y-0"
                    : "max-h-0 opacity-0 transform -translate-y-2"
                }`}
              >
                <Button
                  type="submit"
                  className="w-full h-12 rounded-xl bg-dld-violet hover:bg-dld-violet/90 gradient-btn"
                  disabled={isLoading || !email}
                >
                  {isLoading ? "Sending code..." : "Send verification code"}
                  {!isLoading && lastUsedChip("email")}
                </Button>
              </div>
            </form>

            {/* or divider */}
            <div className="my-4">
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-[13px]">
                  <span className="bg-background px-3 text-muted-foreground">or</span>
                </div>
              </div>
            </div>

            {/* Google authentication */}
            <div>
              <Button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleLoading}
                className="w-full flex items-center justify-center gap-2 rounded-xl h-12 border-0 bg-muted text-foreground hover:bg-muted/70"
                variant="outline"
              >
                {googleLoading ? (
                  <ReloadIcon className="h-4 w-4 animate-spin" />
                ) : (
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M17.64 9.20454C17.64 8.56636 17.5827 7.95272 17.4764 7.36363H9V10.845H13.8436C13.635 11.97 13.0009 12.9231 12.0477 13.5613V15.8195H14.9564C16.6582 14.2527 17.64 11.9454 17.64 9.20454Z" fill="#4285F4"/>
                    <path d="M8.99976 18C11.4298 18 13.467 17.1941 14.9561 15.8195L12.0475 13.5613C11.2416 14.1013 10.2107 14.4204 8.99976 14.4204C6.65567 14.4204 4.67158 12.8372 3.96385 10.71H0.957031V13.0418C2.43794 15.9831 5.48158 18 8.99976 18Z" fill="#34A853"/>
                    <path d="M3.96409 10.71C3.78409 10.17 3.68182 9.59318 3.68182 9C3.68182 8.40682 3.78409 7.83 3.96409 7.29V4.95818H0.957273C0.347727 6.17318 0 7.54773 0 9C0 10.4523 0.347727 11.8268 0.957273 13.0418L3.96409 10.71Z" fill="#FBBC05"/>
                    <path d="M8.99976 3.57955C10.3211 3.57955 11.5075 4.03364 12.4402 4.92545L15.0216 2.34409C13.4629 0.891818 11.4257 0 8.99976 0C5.48158 0 2.43794 2.01682 0.957031 4.95818L3.96385 7.29C4.67158 5.16273 6.65567 3.57955 8.99976 3.57955Z" fill="#EA4335"/>
                  </svg>
                )}
                <span>Continue with Google</span>
                {lastUsedChip("google")}
              </Button>
            </div>

            {/* X (Twitter) authentication — a neutral secondary like Google,
                not a violet primary (review direction 2026-08-11). */}
            <div>
              <Button
                type="button"
                onClick={handleTwitterSignIn}
                disabled={twitterLoading}
                className="w-full flex items-center justify-center gap-2 rounded-xl h-12 border-0 bg-muted text-foreground hover:bg-muted/70"
                variant="outline"
              >
                {twitterLoading ? (
                  <ReloadIcon className="h-4 w-4 animate-spin" />
                ) : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                )}
                <span>Continue with X</span>
                {lastUsedChip("x")}
              </Button>
            </div>

            {/* Wallet option */}
            {/* <Button
              variant="outline"
              type="button"
              onClick={handleWalletConnect}
              disabled={isProcessing}
              className="w-full flex items-center justify-center gap-2"
            >
              {isProcessing ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="#555555" xmlns="http://www.w3.org/2000/svg">
                  <path d="M17.5 8.5H21C21.2652 8.5 21.5196 8.60536 21.7071 8.79289C21.8946 8.98043 22 9.23478 22 9.5V14.5C22 14.7652 21.8946 15.0196 21.7071 15.2071C21.5196 15.3946 21.2652 15.5 21 15.5H17.5C17.2348 15.5 16.9804 15.3946 16.7929 15.2071C16.6054 15.0196 16.5 14.7652 16.5 14.5V9.5C16.5 9.23478 16.6054 8.98043 16.7929 8.79289C16.9804 8.60536 17.2348 8.5 17.5 8.5ZM3 5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H19C19.5304 3 20.0391 3.21071 20.4142 3.58579C20.7893 3.96086 21 4.46957 21 5V6.5H16.5C15.9696 6.5 15.4609 6.71071 15.0858 7.08579C14.7107 7.46086 14.5 7.96957 14.5 8.5V15.5C14.5 16.0304 14.7107 16.5391 15.0858 16.9142C15.4609 17.2893 15.9696 17.5 16.5 17.5H21V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V5Z" />
                </svg>
              )}
              <span>{isProcessing ? "Connecting..." : "Continue with Wallet"}</span>
            </Button> */}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="otp">Verification code</Label>
              <OtpInput
                length={6}
                onComplete={verifyOtp}
                disabled={isLoading}
              />
            </div>

            {isLoading && (
              <div className="mt-4">
                <div className="h-1 w-full bg-muted rounded overflow-hidden">
                  <div className="h-full bg-primary animate-pulse-slow" style={{ width: "100%" }}></div>
                </div>
                <p className="text-center text-sm text-muted-foreground mt-2">Verifying...</p>
              </div>
            )}

            <div className="flex justify-between items-center">
              <Button
                variant="outline"
                onClick={resetOtpState}
                disabled={isLoading}
              >
                Back
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
} 
