"use client";

import { useEffect, useState } from "react";
import useAuth from "@/hooks/useAuth";
import { dispatchAuthStateChange } from "@/utils/authEvents";
import { frontendAuthService } from "@/services/frontendAuthService";
import { AUTH_ACTIONS } from "@/constants";
import { isUserNew } from "@/utils/auth";
import { getPendingSign, clearPendingSign } from "@/utils/pendingNominationSign";
import { setPendingPostSignEngage } from "@/utils/pendingPostSignEngage";
import { postPendingNominationSignature } from "@/utils/postPendingNominationSignature";
import { leaveCallback, takeReturnTo, withAuthParam } from "../_lib/returnTo";
import { CallbackError, CallbackPending } from "./CallbackScreens";

/**
 * MODULE-LEVEL guard, as in `pages/auth/signin-with-google-callback.tsx` (see
 * its writeup): the mount effect has been seen running its body twice for one
 * sign-in, and `returnTo` is a destructive read, so a second run would re-POST
 * `/api/v2/auth`, re-fire the analytics event and send the fan home. A module
 * flag covers both a re-fired effect and a second instance; a new page load
 * resets it.
 */
let googleCallbackRan = false;

/** TEST-ONLY: reset the module guard between renders in one jest file. */
export function __resetGoogleCallbackGuardForTests(): void {
  googleCallbackRan = false;
}

/**
 * /auth/signin-with-google-callback — Supabase's Google OAuth `redirectTo`.
 * The body of the Pages callback, unchanged except for how it leaves
 * (`leaveCallback`, a full navigation — see `_lib/returnTo.ts`).
 */
export function GoogleCallback() {
  const { authenticate } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (googleCallbackRan) return;
    googleCallbackRan = true;
    const handleSignInCallback = async () => {
      try {
        const { data, error: sessionError } = await frontendAuthService.getSession();

        if (sessionError) {
          throw new Error(sessionError.message);
        }

        if (data.session) {
          const userData = data.session.user;

          if (!userData) {
            throw new Error("Failed to get Google user data");
          }

          const email = userData.email;
          const firstName = userData.user_metadata?.full_name?.split(" ")[0] || userData.user_metadata?.name?.split(" ")[0] || "";
          const lastName =
            userData.user_metadata?.full_name?.split(" ").slice(1).join(" ") ||
            userData.user_metadata?.name?.split(" ").slice(1).join(" ") ||
            "";

          if (!email) {
            throw new Error("Could not retrieve email from Google authentication data");
          }

          // The Pages callback's Google avatar upload is still commented out
          // there (a TODO), so the profile gets no image from Google.
          const fileName = "";

          // DEEP LOGIN FLOW - Authenticate with Google
          const result = await authenticate({
            action: AUTH_ACTIONS.DEEP_LOGIN_GOOGLE,
            email: email,
            supabase_user_id: userData.id,
            first_name: firstName,
            last_name: lastName,
            image_url: fileName,
          });

          if (!result) {
            throw new Error("Failed to authenticate with Google");
          }

          // Captured on the server by the sign-in action (auth_v1:google_signin_success).
          const isNewUser = isUserNew(userData);

          dispatchAuthStateChange(true);

          // A vote started with "Sign with Google" on a nomination page resumes
          // here. Google always returns an email (checked above).
          const pending = getPendingSign();
          if (pending) {
            await postPendingNominationSignature(pending, { first_name: firstName, last_name: lastName });
            clearPendingSign();
            setPendingPostSignEngage({ podcastId: pending.podcastId, xHandle: pending.xHandle });
            // A new account is owed onboarding here too (`?auth=google`), after the vote lands.
            leaveCallback(withAuthParam(pending.returnTo, isNewUser ? "google" : null, window.location.origin));
            return;
          }

          const returnTo = takeReturnTo("/");
          // New user: `?auth=google` asks the landing page for onboarding.
          leaveCallback(isNewUser ? withAuthParam(returnTo, "google", window.location.origin) : returnTo);
        } else {
          setError("No session found after Google authentication");
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Google sign-in failed";
        console.error("Google sign-in error:", err);
        setError(errorMessage);
      }
    };

    void handleSignInCallback();
  }, [authenticate]);

  if (error) {
    return (
      <CallbackError
        title="Google Sign-In Error"
        messages={[error]}
        action="Return to Home"
        onAction={() => leaveCallback("/")}
      />
    );
  }

  return <CallbackPending title="Completing sign-in" body="Please wait while we finish the sign-in process." />;
}
