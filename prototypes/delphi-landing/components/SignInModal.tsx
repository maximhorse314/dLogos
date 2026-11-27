import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { OtpInput } from "@/components/ui/otp-input";
import { useOtpVerification } from "@/hooks/useOtpVerification";
import { useTwitter } from "@/hooks/useTwitter";
import { useGoogle } from "@/hooks/useGoogle";
import { getLastSignInMethod, type SignInMethod } from "@/utils/auth/lastSignInMethod";
import { triggerOnboardingForNewUser } from "@/components/auth/triggerOnboarding";
import { lockScroll } from "./scrollLock";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";

/**
 * Sign in, in the landing's own language.
 *
 * The app's shared AuthenticationDialog is correct but wears the app's design
 * system (shadcn dialog, app radii, app type) — dropped onto the paper landing
 * it reads as a different product. This is the same FLOW in the landing's
 * skin: paper surface, Author display, hairline fields, the page's own primary
 * and secondary buttons.
 *
 * It is NOT a re-implementation of auth. Every action runs through the exact
 * hooks the shared dialog uses — useOtpVerification (email OTP),
 * useTwitter().linkTwitter and useGoogle().signInWithGoogle — so there is one
 * auth implementation and this is only a face for it. Restyling the shared
 * dialog instead would have changed every other surface that mounts it.
 */
export function SignInModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const {
    isLoading,
    error: otpError,
    showOtpInput,
    requestOtp,
    verifyOtp,
    resetOtpState,
    setError,
  } = useOtpVerification({
    email,
    // This is the door most signed-out visitors actually use, so a fresh
    // email signup has to open onboarding here too (QA-01) - the app's
    // AuthenticationFlow wrapper does this but this landing-skinned modal
    // talks to useOtpVerification directly and never did.
    onSuccess: (result) => {
      if (result?.isNewUser) triggerOnboardingForNewUser(router);
      onClose();
    },
  });
  const { linkTwitter, isLoading: xLoading } = useTwitter();
  const { signInWithGoogle, isLoading: googleLoading } = useGoogle();

  const error = localError ?? otpError;
  const busy = isLoading || xLoading || googleLoading;

  // Read on open, never during render: the answer lives in localStorage, and
  // / is statically prerendered — rendering it would bake one visitor's hint
  // into the HTML everyone gets, and mismatch on hydration (g116).
  const [lastMethod, setLastMethod] = useState<SignInMethod | null>(null);
  useEffect(() => {
    if (open) setLastMethod(getLastSignInMethod());
  }, [open]);

  // Reset on close so reopening never resumes someone else's half-finished
  // attempt (the shared dialog does the same).
  useEffect(() => {
    if (open) return;
    resetOtpState();
    setLocalError(null);
    setEmail("");
  }, [open, resetOtpState]);

  // `onClose` is an inline arrow at the call site, so it is a new function on
  // every render. Holding it in a ref keeps the effect below keyed on `open`
  // ALONE — depending on the callback re-ran the effect on every render, and
  // each re-run captured the previous run's own "hidden" as the value to
  // restore, so closing the modal left the page permanently unscrollable.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Modal behaviour: park the page out of the tab order, hold scroll (via
  // lockScroll — nestable with the mobile nav sheet, see that module),
  // Escape closes. Mirrors the landing nav's mobile sheet (Nav.tsx), which
  // hit the inert trap first:
  //
  // This modal renders inside AppShell's signed-out <main className=
  // "contents">, so blindly inerting "main, footer" inerts an ancestor of
  // the modal itself. Chromium skips inert subtrees during hit-testing, so
  // every control in the sheet went dead and focus() was refused. Skip any
  // element that contains the sheet.
  useEffect(() => {
    if (!open) return undefined;
    const unlockScroll = lockScroll();
    // AppLayout's signed-out effect resets html overflow on resize, which
    // would drop the lock if the viewport changes while the modal is open.
    // Registering after AppLayout means this listener runs last and wins.
    const relock = () => {
      document.body.style.overflow = "hidden";
      document.documentElement.style.overflow = "hidden";
    };
    window.addEventListener("resize", relock);
    const sheet = sheetRef.current;
    const behind = Array.from(document.querySelectorAll("main, footer")).filter(
      (el) => !sheet || !el.contains(sheet)
    );
    behind.forEach((el) => el.setAttribute("inert", ""));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    emailRef.current?.focus();
    return () => {
      window.removeEventListener("resize", relock);
      unlockScroll();
      behind.forEach((el) => el.removeAttribute("inert"));
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const submitEmail = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      setLocalError(null);
      if (!email.trim()) {
        setError("Enter your email to continue.");
        return;
      }
      requestOtp();
    },
    [email, requestOtp, setError]
  );

  const runProvider = useCallback(async (fn: () => Promise<unknown>, label: string) => {
    setLocalError(null);
    try {
      await fn();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : `${label} sign in failed.`);
    }
  }, []);

  if (!open) return null;

  /** Marks the control they used last time. Renders inside the button, so it
   *  is part of its accessible name rather than a decoration beside it. */
  const lastUsedChip = (method: SignInMethod) =>
    lastMethod === method ? <span className={s.authLastUsed}>Last used</span> : null;

  return (
    <div className={s.authOverlay} role="presentation" onMouseDown={onClose}>
      <div
        ref={sheetRef}
        className={s.authSheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="signin-title"
        // The overlay closes on click; the sheet must not pass its own clicks up.
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button type="button" className={s.authClose} onClick={onClose} aria-label="Close sign in">
          ×
        </button>

        <h2 id="signin-title" className={s.authTitle}>
          {showOtpInput ? "Check your email." : "Sign in to dLogos."}
        </h2>
        <p className={s.authSub}>
          {showOtpInput
            ? `We sent a six digit code to ${email}.`
            : "Vote on the conversations you want to hear, and shape what gets asked."}
        </p>

        {showOtpInput ? (
          <div className={s.authOtp}>
            <OtpInput length={6} onComplete={verifyOtp} disabled={isLoading} />
            <button
              type="button"
              className={s.authTextLink}
              onClick={() => {
                resetOtpState();
                setLocalError(null);
              }}
            >
              Use a different email
            </button>
          </div>
        ) : (
          <>
            <form className={s.authForm} onSubmit={submitEmail}>
              {/* Label above the field, never a placeholder standing in for one. */}
              <label className={s.authLabel} htmlFor="signin-email">
                Email
              </label>
              <input
                ref={emailRef}
                id="signin-email"
                className={s.authInput}
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
              />
              <button className={s.btnPrimary} type="submit" disabled={busy}>
                {isLoading ? "Sending the code..." : "Continue with email"}
                {!isLoading && lastUsedChip("email")}
              </button>
            </form>

            <div className={s.authDivider}>
              <span>or</span>
            </div>

            <div className={s.authProviders}>
              <button
                type="button"
                className={s.btnSecondary}
                disabled={busy}
                onClick={() =>
                  runProvider(
                    () => linkTwitter({ redirectCallback: "signin-with-x-callback" }),
                    "X"
                  )
                }
              >
                Continue with X
                {lastUsedChip("x")}
              </button>
              <button
                type="button"
                className={s.btnSecondary}
                disabled={busy}
                onClick={() => runProvider(() => signInWithGoogle(), "Google")}
              >
                Continue with Google
                {lastUsedChip("google")}
              </button>
            </div>
          </>
        )}

        {/* Failures are surfaced, never swallowed. */}
        {error !== null && error !== "" && (
          <p className={s.authError} role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
