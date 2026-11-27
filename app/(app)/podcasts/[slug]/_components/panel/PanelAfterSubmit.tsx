"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { createPortal } from "react-dom";
import { Heart, Users } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/atoms/button/Button";
import { OtpInput } from "@/components/ui/otp-input";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import { cn } from "@/utils/utils";

// The site's own favorites picker: onboarding opened at its favorites step, the
// same door as the sidebar's "Add favorites" and the nominate flow's Favorites
// tab. Loaded only when the button is pressed.
const OnboardingFlow = dynamic(() => import("@/app/_shared/onboarding/OnboardingFlow").then((m) => m.OnboardingFlow), {
  ssr: false,
});

const CARD = "rounded-2xl border border-dld-rule/15 bg-dld-surface p-6";
const ACTION = "inline-flex h-10 items-center rounded-xl px-4 text-[15px] font-medium";

/**
 * After Submit, for someone not signed in: the six-digit dLogos sign-in code
 * sent to the email they gave. Their response is already saved, so a slow
 * email never costs the panel a question; "Skip for now" moves on.
 */
export function PanelCodeStep({
  email,
  busy,
  error,
  onCode,
  onResend,
  onSkip,
}: {
  email: string;
  busy: boolean;
  error: string | null;
  onCode: (code: string) => void;
  onResend: () => void;
  onSkip: () => void;
}) {
  return (
    <div className={cn(CARD, "text-center")} data-testid="panel-code-step">
      <p className="font-author text-[24px] font-medium leading-tight text-dld-text">Check your email</p>
      <p className="mx-auto mt-2 max-w-sm text-[15px] text-dld-textSoft">
        We sent a six digit code to <span className="font-medium text-dld-text">{email}</span>. Enter it to finish submitting and sign in to dLogos.
      </p>
      {/* OtpInput renders its boxes and its own hint line as siblings: stack them, as the sign-in dialog does. */}
      <div className="mx-auto mt-5 flex flex-col items-center gap-2">
        <OtpInput length={6} onComplete={onCode} disabled={busy} />
      </div>
      {error && (
        <p className="mt-3 text-[14px] text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
      <div className="mt-5 flex items-center justify-center gap-5 text-[14px] text-dld-textMute">
        <button type="button" className="underline underline-offset-2 hover:text-dld-text disabled:opacity-50" onClick={onResend} disabled={busy}>
          Send a new code
        </button>
        <button type="button" className="underline underline-offset-2 hover:text-dld-text" onClick={onSkip}>
          Skip for now
        </button>
      </div>
    </div>
  );
}

/**
 * The thank-you, then two next steps on the site: pick favorite podcasts and
 * speakers (signed-in only, the picker writes to the account) and see the
 * show's guest nominations.
 */
export function PanelThanks({
  message,
  signedIn,
  podcastSlug,
  showName,
  onAskAnother,
  onLeave,
}: {
  message: string;
  signedIn: boolean;
  podcastSlug: string;
  showName: string;
  onAskAnother: () => void;
  onLeave?: () => void;
}) {
  const [picking, setPicking] = useState(false);

  return (
    <div className="flex flex-col gap-4" data-testid="panel-thanks">
      <div className={cn(CARD, "text-center")} role="status" aria-live="polite">
        <p className="font-author text-[26px] font-medium leading-tight text-dld-text">Thank you for submitting</p>
        <p className="mt-2 text-[15px] text-dld-textSoft">{message}</p>
        <Button type="button" variant="ghost" size="sm" className="mt-5" onClick={onAskAnother}>
          Ask another question
        </Button>
      </div>

      <div className={cn("grid grid-cols-1 gap-4", signedIn && "sm:grid-cols-2")}>
        {signedIn && (
          <div className={CARD}>
            <Heart className="h-5 w-5 text-dld-goldInk" aria-hidden="true" />
            <p className="mt-3 font-author text-[19px] font-medium leading-snug text-dld-text">Pick your favorite podcasts and speakers</p>
            <p className="mt-1 text-[14px] text-dld-textSoft">Follow the shows and people you want to hear more from.</p>
            <button type="button" className={cn(buttonVariants({ variant: "primary", size: "sm" }), ACTION, "mt-4")} onClick={() => setPicking(true)}>
              <span className="relative z-10">Pick favorites</span>
            </button>
          </div>
        )}
        <div className={CARD}>
          <Users className="h-5 w-5 text-dld-goldInk" aria-hidden="true" />
          <p className="mt-3 font-author text-[19px] font-medium leading-snug text-dld-text">See who fans want on {showName}</p>
          <p className="mt-1 text-[14px] text-dld-textSoft">Vote on the guests nominated for the show, or nominate someone.</p>
          <SiteLink href={`/podcasts/${podcastSlug}#nominations`} onClick={onLeave} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), ACTION, "mt-4")}>
            <span className="relative z-10">View nominations</span>
          </SiteLink>
        </div>
      </div>

      {picking &&
        createPortal(
          <>
            <OnboardingFlow method={null} initialStep={2} purpose="favorites" onDone={() => setPicking(false)} />
            <LazyToaster />
          </>,
          document.body,
        )}
    </div>
  );
}
