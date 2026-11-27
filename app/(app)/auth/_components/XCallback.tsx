"use client";

import { useEffect, useState, type FormEvent } from "react";
import useAuth from "@/hooks/useAuth";
import { dispatchAuthStateChange } from "@/utils/authEvents";
import { getUserInfo, type StoredUserInfo } from "@/utils/userStorage";
import { frontendAuthService } from "@/services/frontendAuthService";
import { uploadAvatar } from "@/lib/storage/avatarUpload";
import { getHighResTwitterAvatar, formatTwitterHandle, createXAvatarFilename } from "@/utils/utils";
import { AUTH_ACTIONS } from "@/constants";
import { getPendingSign, clearPendingSign, type PendingNominationSign } from "@/utils/pendingNominationSign";
import { setPendingPostSignEngage } from "@/utils/pendingPostSignEngage";
import { postPendingNominationSignature } from "@/utils/postPendingNominationSignature";
import { leaveCallback, takeReturnTo, withAuthParam } from "../_lib/returnTo";
import { CallbackError, CallbackPending } from "./CallbackScreens";

type AwaitingEmailState = {
  pending: PendingNominationSign;
  firstName: string;
  lastName: string;
  /** `?auth=x` for the return URL, or null (see the new-account rule below). */
  onboarding: "x" | null;
};

/**
 * MODULE-LEVEL guard, as in `pages/auth/signin-with-x-callback.tsx` and for the
 * same reason as the Google callback's: a second run of the effect would spend
 * `returnTo` again and send the fan home.
 */
let xCallbackRan = false;

/** TEST-ONLY: reset the module guard between renders in one jest file. */
export function __resetXCallbackGuardForTests(): void {
  xCallbackRan = false;
}

/**
 * /auth/signin-with-x-callback — Supabase's X OAuth `redirectTo` for a sign-in
 * (a new user's deep login, or a shallow email user going deep). Also resumes a
 * vote interrupted by the sign-in (`utils/pendingNominationSign`), asking for an
 * email when X shares none. The body of the Pages callback, unchanged except for
 * how it leaves (`leaveCallback`, a full navigation — see `_lib/returnTo.ts`).
 */
export function XCallback() {
  const { authenticate, error: authError } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [awaitingEmail, setAwaitingEmail] = useState<AwaitingEmailState | null>(null);
  const [pendingEmailInput, setPendingEmailInput] = useState("");
  const [pendingEmailError, setPendingEmailError] = useState<string | null>(null);
  const [submittingPendingEmail, setSubmittingPendingEmail] = useState(false);

  useEffect(() => {
    if (xCallbackRan) return;
    xCallbackRan = true;
    const supabase = frontendAuthService.getClient();
    const handleAuthCallback = async () => {
      try {
        const { data, error: sessionError } = await frontendAuthService.getSession();

        if (sessionError) {
          throw new Error(sessionError.message);
        }

        if (data.session) {
          const userData = data.session.user;

          if (!userData) {
            throw new Error("Failed to get user data");
          }

          const twitterHandle = formatTwitterHandle(userData.user_metadata?.user_name);

          const userInfo: StoredUserInfo | null = getUserInfo();

          const firstName = userData.user_metadata?.name?.split(" ")?.[0] || userData.user_metadata?.preferred_username;
          const lastName = userData.user_metadata?.name?.split(" ")?.[1];

          let twitterAvatarUrl = userData.user_metadata?.avatar_url;
          if (twitterAvatarUrl) {
            twitterAvatarUrl = getHighResTwitterAvatar(twitterAvatarUrl);
          }

          let fileName = "";

          // Store the X avatar once (the filename is derived from the handle + URL).
          if (twitterAvatarUrl) {
            try {
              fileName = createXAvatarFilename(twitterHandle, twitterAvatarUrl);

              const { data: fileList } = await supabase.storage.from("avatars").list("", { search: fileName });

              const fileExists = fileList && fileList.length > 0 && fileList.some((file: { name: string }) => file.name === fileName);

              if (!fileExists) {
                const imageResponse = await fetch(twitterAvatarUrl);
                const imageBlob = await imageResponse.blob();

                const avatarFile = new File([imageBlob], fileName, { type: imageBlob.type });

                const { error: uploadError } = await uploadAvatar(fileName, avatarFile);

                if (uploadError) {
                  console.error("Error uploading Twitter profile image:", uploadError);
                }
              }
            } catch (imgError) {
              console.error("Error processing Twitter profile image:", imgError);
            }
          }

          const result = await authenticate({
            action: userInfo?.id ? AUTH_ACTIONS.SHALLOW_TO_DEEP_X : AUTH_ACTIONS.DEEP_LOGIN_X,
            id: userInfo?.id,
            email: userInfo?.email || userData.email || "",
            x_handle: twitterHandle || undefined,
            supabase_user_id: userData.id,
            first_name: userInfo?.first_name || firstName,
            last_name: userInfo?.last_name || lastName,
            image_url: fileName,
          });

          if (!result) {
            throw new Error("Failed to authenticate with Twitter account");
          }

          dispatchAuthStateChange(true);
          // `?auth=x` (onboarding) unless the account already had an X handle (the sign-in says).
          const onboarding = result.had_x_handle ? null : "x";

          // A vote started with "Sign with X" on a nomination page resumes here, as the signed-in
          // account's vote (castVoteAction, the identity cookie the sign-in just set). An X account
          // with no email signs in under the session's own address (a shallow session going deep),
          // so the vote resumes at once; the email step is only for a session with no address at all.
          const pending = getPendingSign();
          if (pending) {
            const email = userData.email || userInfo?.email;
            if (!email) {
              setAwaitingEmail({ pending, firstName: firstName ?? "", lastName: lastName ?? "", onboarding });
              return;
            }
            await postPendingNominationSignature(pending, {
              first_name: firstName ?? "",
              last_name: lastName ?? "",
            });
            clearPendingSign();
            setPendingPostSignEngage({ podcastId: pending.podcastId, xHandle: pending.xHandle });
            leaveCallback(withAuthParam(pending.returnTo, onboarding, window.location.origin));
            return;
          }

          leaveCallback(withAuthParam(takeReturnTo("/"), onboarding, window.location.origin));
        } else {
          setError("No session found after authentication");
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Authentication failed";
        console.error("Auth callback error:", err);
        setError(errorMessage);
      }
    };

    void handleAuthCallback();
  }, [authenticate]);

  const handlePendingEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!awaitingEmail) return;
    const trimmed = pendingEmailInput.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmed)) {
      setPendingEmailError("Enter a valid email address.");
      return;
    }
    setPendingEmailError(null);
    setSubmittingPendingEmail(true);
    try {
      // The vote is the signed-in account's (the identity cookie), never the typed address.
      await postPendingNominationSignature(awaitingEmail.pending, {
        first_name: awaitingEmail.firstName,
        last_name: awaitingEmail.lastName,
      });
      clearPendingSign();
      setPendingPostSignEngage({ podcastId: awaitingEmail.pending.podcastId, xHandle: awaitingEmail.pending.xHandle });
      leaveCallback(withAuthParam(awaitingEmail.pending.returnTo, awaitingEmail.onboarding, window.location.origin));
    } catch (err) {
      setPendingEmailError(err instanceof Error ? err.message : "Couldn't complete your signature.");
    } finally {
      setSubmittingPendingEmail(false);
    }
  };

  if (error || authError) {
    return (
      <CallbackError
        title="Authentication Error"
        messages={[error, authError]}
        action="Return to Home"
        onAction={() => leaveCallback("/")}
      />
    );
  }

  if (awaitingEmail) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-6">
        <form onSubmit={handlePendingEmailSubmit} className="w-full max-w-sm space-y-4" aria-labelledby="pending-email-heading">
          <h2 id="pending-email-heading" className="text-xl font-bold text-center">
            Add your email to complete signing
          </h2>
          <p className="text-sm text-muted-foreground text-center">
            X didn&apos;t share an email address with us. We&apos;ll attach this to your signature so we can confirm it&apos;s real.
          </p>
          <label htmlFor="pending-email-input" className="sr-only">
            Email
          </label>
          <input
            id="pending-email-input"
            type="email"
            inputMode="email"
            autoFocus
            required
            value={pendingEmailInput}
            onChange={(e) => setPendingEmailInput(e.target.value)}
            placeholder="you@example.com"
            className="w-full h-12 px-3 rounded-md border border-input bg-transparent text-sm"
          />
          {pendingEmailError && (
            <p role="alert" className="text-sm text-red-500">
              {pendingEmailError}
            </p>
          )}
          <button
            type="submit"
            disabled={submittingPendingEmail}
            className="w-full h-12 rounded-md bg-primary text-white text-sm font-medium disabled:opacity-60"
          >
            {submittingPendingEmail ? "Signing…" : "Complete signing"}
          </button>
        </form>
      </div>
    );
  }

  return <CallbackPending title="Completing your sign-in" body="Please wait while we finish the authentication process." />;
}
