"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ChevronRight, Loader2, Mail } from "lucide-react";
import { OtpInput } from "@/components/ui/otp-input";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { useAuthState } from "@/hooks/useAuthState";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useOtpVerification } from "@/hooks/useOtpVerification";
import { captureEvent } from "@/utils/analytics";
import { cn } from "@/utils/utils";
import { getUserInfo } from "@/utils/userStorage";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import { OnboardingFlow } from "@/app/_shared/onboarding/OnboardingFlow";
import { Ambient, FloatingAvatars, GlassInput, PrimaryButton, QuietButton, Reveal, WelcomeHero } from "@/app/_shared/onboarding/ui";
import { START_PAGE } from "@/app/_shared/onboarding/copy";
import { cleanStartName, firstNameOf, startGreeting } from "@/app/_shared/onboarding/start";
import { clearOnboarding, markOnboarded } from "@/app/_shared/onboarding/trigger";

const noSubscribe = () => () => {};

/**
 * The link's `?name=`, read in the browser: undefined on the server and while hydrating (the page is built
 * once, for every name), then the cleaned name or null.
 */
function useStartName(): string | null | undefined {
  const search = useSyncExternalStore(noSubscribe, () => window.location.search, () => undefined);
  return search === undefined ? undefined : cleanStartName(new URLSearchParams(search).get("name"));
}

/**
 * `/start`: the get-started link. "Welcome, <name>!" from `?name=` (or "Welcome to dLogos!"), what the
 * next minute holds, then an email code. Once signed in (or already signed in on arrival) onboarding runs
 * over the page, from the first-name step with the link's name filled in, and finishing lands on the home
 * feed. It runs for every account that opens the link, onboarded before or not: the link is an invite.
 */
export function StartFlow() {
  const router = useRouter();
  const name = useStartName();
  const { userSignedIn, isLoaded } = useAuthState();
  const [signedInHere, setSignedInHere] = useState(false);
  const onboarding = signedInHere || (isLoaded && userSignedIn);

  const viewed = useRef(false);
  useEffect(() => {
    if (!isLoaded || name === undefined || viewed.current) return;
    viewed.current = true;
    captureEvent(ANALYTICS_EVENTS.onboarding.startViewed, { has_name: !!name, signed_in: userSignedIn });
  }, [isLoaded, name, userSignedIn]);

  const finish = () => {
    const user = getUserInfo();
    if (user) markOnboarded(user.id);
    clearOnboarding();
    router.push("/");
  };

  return (
    <>
      <StartFrame>
        {!onboarding && (
          <EmailCode
            ready={name !== undefined}
            greeting={name === undefined ? null : startGreeting(name)}
            firstName={firstNameOf(name ?? null)}
            onSignedIn={() => setSignedInHere(true)}
          />
        )}
      </StartFrame>
      {onboarding && (
        <>
          <OnboardingFlow method={signedInHere ? "email" : null} initialStep={4} initialFirstName={firstNameOf(name ?? null)} onDone={finish} />
          <LazyToaster />
        </>
      )}
    </>
  );
}

/** The page around the sign-in: onboarding's dark field and marks, the logo, and the step in the middle. */
export function StartFrame({ children }: { children?: React.ReactNode }) {
  const wide = useMediaQuery("(min-width: 1280px)");
  return (
    <div className="dark fixed inset-0 overflow-hidden bg-[#09090b] font-author text-white antialiased" data-start-page>
      <Ambient />
      {wide && <FloatingAvatars />}
      <div className="relative h-full overflow-y-auto overscroll-contain">
        <div className="mx-auto flex min-h-full w-full max-w-xl flex-col items-center px-5 pb-[max(28px,env(safe-area-inset-bottom))] pt-[max(20px,env(safe-area-inset-top))] sm:px-6 sm:pt-8">
          <Image src="/dLogos_full_text_white.svg" alt="dLogos" width={140} height={40} className="h-8 w-auto sm:h-9" priority />
          <div className="flex w-full flex-1 flex-col items-center justify-center py-8 sm:py-12 [@media(max-height:700px)]:py-5">{children}</div>
        </div>
      </div>
    </div>
  );
}

/**
 * The email, then the code. `ready` is false in the built page and while it hydrates: the form is drawn but
 * inert, so a tap before the script runs cannot submit it natively (a reload that loses the email).
 */
function EmailCode({
  ready,
  greeting,
  firstName,
  onSignedIn,
}: {
  ready: boolean;
  greeting: string | null;
  firstName: string;
  onSignedIn: () => void;
}) {
  const [email, setEmail] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  // A wrong code clears the boxes for the next try.
  const [attempt, setAttempt] = useState(0);
  const { isLoading, error: otpError, showOtpInput, requestOtp, verifyOtp, resetOtpState } = useOtpVerification({
    email: email.trim(),
    onSuccess: onSignedIn,
    // A new account starts with the link's first name; an existing one keeps its own.
    userMetadata: firstName ? { first_name: firstName } : undefined,
  });
  const error = localError ?? otpError;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!email.trim()) {
      setLocalError(START_PAGE.missingEmail);
      return;
    }
    void requestOtp();
  };

  if (showOtpInput) {
    return (
      <div className="flex w-full max-w-sm flex-col items-center text-center" data-start-code>
        <Reveal>
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-dld-violet/15 text-[#a594ff] shadow-[inset_0_0_0_1px_rgba(130,107,255,0.35)]">
            <Mail className="h-6 w-6" aria-hidden />
          </span>
        </Reveal>
        <Reveal delay={0.06}>
          <h1 className="mt-6 text-balance text-[30px] font-semibold leading-tight tracking-[-0.025em] sm:text-4xl">{START_PAGE.codeTitle}</h1>
          <p className="mt-3 text-pretty text-[15px] leading-relaxed text-white/60 sm:text-base">{START_PAGE.codeLine(email.trim())}</p>
        </Reveal>
        <Reveal delay={0.12} className="mt-8 w-full">
          <OtpInput
            key={attempt}
            length={6}
            onComplete={(otp) => {
              void verifyOtp(otp).then((result) => {
                if (result && "error" in result) setAttempt((n) => n + 1);
              });
            }}
            disabled={isLoading}
            showHint={false}
            inputClassName="h-14 w-11 rounded-xl border-white/15 bg-white/[0.05] text-xl text-white shadow-none focus-visible:ring-0 focus:border-[#826bff] focus:shadow-[0_0_0_4px_rgba(130,107,255,0.2)] min-[400px]:w-12"
          />
        </Reveal>
        <p className={cn("mt-4 min-h-5 text-sm", error ? "text-red-400" : "text-white/55")} role={error ? "alert" : undefined} aria-live="polite">
          {isLoading ? START_PAGE.checking : error}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center">
          <QuietButton onClick={() => void requestOtp()} disabled={isLoading} data-start-resend>
            {START_PAGE.resend}
          </QuietButton>
          <QuietButton
            onClick={() => {
              resetOtpState();
              setLocalError(null);
            }}
            data-start-change-email
          >
            {START_PAGE.changeEmail}
          </QuietButton>
        </div>
      </div>
    );
  }

  return (
    <WelcomeHero greeting={greeting} line={START_PAGE.line}>
      <Reveal delay={0.36} className="mt-8 w-full [@media(max-height:700px)]:mt-6">
        <form className="flex w-full flex-col gap-3" onSubmit={submit} noValidate inert={!ready || undefined} data-start-email>
          <label className="sr-only" htmlFor="start-email">
            Email
          </label>
          <GlassInput
            id="start-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isLoading}
            aria-invalid={error ? true : undefined}
            aria-describedby="start-email-note"
          />
          <PrimaryButton type="submit" disabled={isLoading} className="w-full">
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {START_PAGE.sending}
              </>
            ) : (
              <>
                {START_PAGE.cta} <ChevronRight className="-mr-1 h-[18px] w-[18px]" aria-hidden />
              </>
            )}
          </PrimaryButton>
          <p
            id="start-email-note"
            className={cn("text-center text-[13px]", error ? "text-red-400" : "text-white/45")}
            role={error ? "alert" : undefined}
          >
            {error ?? START_PAGE.fine}
          </p>
        </form>
      </Reveal>
    </WelcomeHero>
  );
}
