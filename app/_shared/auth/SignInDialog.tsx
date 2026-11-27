"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { OtpInput } from "@/components/ui/otp-input";
import { useOtpVerification } from "@/hooks/useOtpVerification";
import { useTwitter } from "@/hooks/useTwitter";
import { useGoogle } from "@/hooks/useGoogle";
import { getLastSignInMethod, type SignInMethod } from "@/utils/auth/lastSignInMethod";
import { getUserInfo } from "@/utils/userStorage";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import { requestOnboarding } from "../onboarding/trigger";
import { refreshViewer } from "../lib/viewer/refresh";
import s from "./signIn.module.css";

const DEFAULT_TITLE = "Sign in to dLogos.";
const DEFAULT_DESCRIPTION = "Vote on the conversations you want to hear, and shape what gets asked.";

export type SignInDialogProps = {
  title?: string;
  description?: string;
  /** Dismissed: the close button, Escape, or the backdrop (not once the code step shows). */
  onClose: () => void;
  /** Email sign-in finished (X / Google leave the page and come back through their callbacks). */
  onSignedIn: () => void;
  /** Runs right before an X / Google redirect leaves the page, for state that has to survive it. */
  onBeforeOAuthRedirect?: () => void;
  /** The X / Google call failed before the page ever left: undo what `onBeforeOAuthRedirect` wrote. */
  onOAuthRedirectFailed?: () => void;
  /**
   * An email-only sign-in found an account for this address and the server sent its code: open
   * on the code step for it (docs/features/auth/playbook.md).
   */
  codeSentTo?: string;
};

/**
 * The App Router's sign-in: email code, X, Google. Mounted only while open, by
 * the nav, a page's `ActionHost`, search and the nominate flow. It wears the
 * production landing's sign-in sheet (`SignInModal`): same copy, the same
 * six-box code entry, X above Google.
 *
 * Built on the shared auth hooks (`useOtpVerification`, `useGoogle`, `useTwitter`
 * and, under them, `useAuth` → `/api/v2/auth`), so sign-in itself has one
 * implementation for both routers. Only the dialog is App Router code: no
 * `next/router`, no shadcn dialog, no Pages-router bridge. A new email account
 * is marked for onboarding (`requestOnboarding`) before the host is told.
 */
export function SignInDialog({
  title = DEFAULT_TITLE,
  description = DEFAULT_DESCRIPTION,
  onClose,
  onSignedIn,
  onBeforeOAuthRedirect,
  onOAuthRedirectFailed,
  codeSentTo,
}: SignInDialogProps) {
  const [email, setEmail] = useState(() => codeSentTo ?? getUserInfo()?.email ?? "");
  const [localError, setLocalError] = useState<string | null>(null);
  // Client-only reads are safe in initialisers: every host mounts this on a click, never on the server.
  const [lastMethod] = useState<SignInMethod | null>(getLastSignInMethod);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);

  const { isLoading, error: otpError, showOtpInput, requestOtp, verifyOtp, resetOtpState } = useOtpVerification({
    email: email.trim(),
    codeSent: !!codeSentTo,
    onSuccess: (result) => {
      if (result?.isNewUser) requestOnboarding("email");
      // The shell's viewer and the page's viewer holes read the new session.
      refreshViewer({ shell: true });
      onSignedIn();
    },
  });
  const { linkTwitter, isLoading: xLoading } = useTwitter();
  const { signInWithGoogle, isLoading: googleLoading } = useGoogle();
  const busy = isLoading || xLoading || googleLoading;
  const error = localError ?? otpError;

  // The host passes a fresh `onClose` every render; Escape must see the latest.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Modal: hold page scroll, take the rest of the page out of the tab order,
  // close on Escape, and hand focus back to whatever opened it. Escape is taken
  // in the capture phase and stopped there, so it closes this sheet and not also
  // what opened it (search, the nav's menus listen on window).
  //
  // Scroll is held on html as well as body: html is the page's scroller here
  // (the root layout keeps body at overflow-x clip so it never becomes a scroll
  // container of its own), so a body-only lock let the page scroll behind the
  // sheet (#567). Both values are put back exactly as found, so a host that
  // already holds the lock (search) still holds it once this closes.
  useEffect(() => {
    const root = rootRef.current;
    const opener = document.activeElement;
    const html = document.documentElement;
    const previousHtmlOverflow = html.style.overflow;
    const previousOverflow = document.body.style.overflow;
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const behind = Array.from(document.body.children).filter((el) => el !== root && !el.hasAttribute("inert"));
    behind.forEach((el) => el.setAttribute("inert", ""));
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKey, true);
    emailRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey, true);
      behind.forEach((el) => el.removeAttribute("inert"));
      html.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousOverflow;
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  const submitEmail = (e: FormEvent) => {
    e.preventDefault();
    // React bubbles a portal's events to its host: a host inside a form must not submit too.
    e.stopPropagation();
    setLocalError(null);
    if (!email.trim()) {
      setLocalError("Enter your email to continue.");
      return;
    }
    void requestOtp();
  };

  const changeEmail = () => {
    resetOtpState();
    setLocalError(null);
  };

  // The hooks report failure by returning false (and toasting); the inline
  // message is what the sheet itself says.
  const startOAuth = async (start: () => Promise<boolean>, provider: string) => {
    setLocalError(null);
    onBeforeOAuthRedirect?.();
    const ok = await start().catch(() => false);
    if (!ok) {
      setLocalError(`${provider} sign in failed. Please try again.`);
      onOAuthRedirectFailed?.();
    }
  };

  const lastUsed = (method: SignInMethod) =>
    lastMethod === method ? <span className={s.lastUsed}>Last used</span> : null;

  return createPortal(
    <>
      {/* Once the code is sent the backdrop stops dismissing: a stray tap while
          switching to the inbox and back would throw the pending code away. */}
      <div ref={rootRef} className={s.overlay} role="presentation" onMouseDown={showOtpInput ? undefined : onClose}>
        <div
          className={s.sheet}
          role="dialog"
          aria-modal="true"
          aria-labelledby="sign-in-title"
          aria-describedby="sign-in-sub"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button type="button" className={s.close} onClick={onClose} aria-label="Close sign in">
            ×
          </button>

          <h2 id="sign-in-title" className={s.title}>
            {showOtpInput ? "Check your email." : title}
          </h2>
          <p id="sign-in-sub" className={s.sub}>
            {showOtpInput
              ? `${codeSentTo && email.trim() === codeSentTo ? "This email has an account. " : ""}We sent a six digit code to ${email.trim()}.`
              : description}
          </p>

          {showOtpInput ? (
            <div className={s.otp}>
              <OtpInput length={6} onComplete={(otp) => void verifyOtp(otp)} disabled={isLoading} />
              <button type="button" className={s.textLink} onClick={changeEmail}>
                Use a different email
              </button>
            </div>
          ) : (
            <>
              <form className={s.form} onSubmit={submitEmail} noValidate>
                <label className={s.label} htmlFor="sign-in-email">
                  Email
                </label>
                <input
                  ref={emailRef}
                  id="sign-in-email"
                  className={s.input}
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                />
                <button className={s.primary} type="submit" disabled={busy}>
                  {isLoading ? "Sending the code..." : "Continue with email"}
                  {isLoading ? null : lastUsed("email")}
                </button>
              </form>

              <div className={s.divider}>
                <span>or</span>
              </div>

              <div className={s.providers}>
                <button
                  type="button"
                  className={s.secondary}
                  disabled={busy}
                  onClick={() => void startOAuth(() => linkTwitter({ redirectCallback: "signin-with-x-callback" }), "X")}
                >
                  Continue with X
                  {lastUsed("x")}
                </button>
                <button
                  type="button"
                  className={s.secondary}
                  disabled={busy}
                  onClick={() => void startOAuth(signInWithGoogle, "Google")}
                >
                  Continue with Google
                  {lastUsed("google")}
                </button>
              </div>
            </>
          )}

          {error ? (
            <p className={s.error} role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </div>
      {/* Beside the overlay, not in it: a toast click must not dismiss the sheet. */}
      <LazyToaster />
    </>,
    document.body,
  );
}
