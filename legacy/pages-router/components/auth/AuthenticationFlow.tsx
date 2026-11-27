import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/atoms/button/Button";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { useAuthState } from "@/hooks/useAuthState";
import { useRouter } from "next/router";

// OnboardingFlow (~2000 lines + KOLSearch/PodcastSearch/NominationSuggestionDeck/
// framer-motion) only ever renders once a real user starts onboarding (gated by
// `showOnboarding` below) — never SEO content, so ssr:false is safe. Dynamic
// rather than a static import: this component is reachable from `Navbar.tsx`
// (via `MobileMenu`), which is in every page's chrome, so a static import here
// dragged the whole 57.8 KB into the shared `_app.js` bundle regardless of
// AppLayout.tsx's own dynamic import of the same component — a 2026-09-17
// bundle-analyzer finding. Mirrors AppLayout.tsx's existing pattern.
const OnboardingFlow = dynamic(
  () => import("@/components/auth/OnboardingFlow").then((m) => m.OnboardingFlow),
  { ssr: false }
);

interface AuthenticationFlowProps {
  onNeedProfileComplete?: () => void;
  onComplete?: () => void; 
  trigger?: React.ReactNode;
  redirectUrl?: string;
  dialogTitle?: string;
  dialogDescription?: string;
  open?: boolean;
}

export function AuthenticationFlow({
  onNeedProfileComplete,
  onComplete,
  trigger,
  redirectUrl,
  dialogTitle = "Log in or sign up",
  dialogDescription = "Enter your email to receive a verification code",
  open = false
}: AuthenticationFlowProps) {
  const router = useRouter();
  const [showAuthDialog, setShowAuthDialog] = useState(open);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const { userSignedIn } = useAuthState();

  // Sync external open prop with internal state
  useEffect(() => {
    setShowAuthDialog(open);
  }, [open]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      document.body.style.overflow = "auto";
    };
  }, []);
  
  const handleAuthComplete = (result: any) => {
    setShowAuthDialog(false);

    if (result && result.isNewUser) {
      // AuthenticationDialog itself now sets ?auth=email and dispatches
      // trigger_onboarding_check for a new OTP user (QA-01) - this used to
      // be the only place that did it, now it just remembers the email for
      // the onboarding profile step.
      setUserEmail(result.profile?.email || "");
      if (onNeedProfileComplete) onNeedProfileComplete();
    } else {
      // If it's an existing user, complete the flow
      if (onComplete) onComplete();
    }
  };
  
  // Function to handle completion of onboarding
  const handleOnboardingComplete = () => {
    setShowOnboarding(false);

    // Remove auth param when onboarding is done
    const newQuery = { ...router.query };
    delete newQuery.auth;
    router.replace({ pathname: router.pathname, query: newQuery }, undefined, { shallow: true });


    if (onComplete) onComplete();
  };

  const triggerElement = (
    <div onClick={() => setShowAuthDialog(true)}>
      {trigger || <Button variant="primary" size="sm">Sign in</Button>}
    </div>
  );

  return (
    <>
      {!userSignedIn && triggerElement}
      
      <AuthenticationDialog 
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={handleAuthComplete}
        allowEditEmail={true}
        title={dialogTitle}
        description={dialogDescription}
      />
      
      {showOnboarding && (
        <OnboardingFlow 
          email={userEmail}
          onComplete={handleOnboardingComplete}
        />
      )}
    </>
  );
} 
