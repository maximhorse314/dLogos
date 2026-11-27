import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { dispatchAuthStateChange } from "@/utils/authEvents";
import useAuth from "@/hooks/useAuth";
import { ReloadIcon } from "@radix-ui/react-icons";
import { getUserInfo, StoredUserInfo } from "@/utils/userStorage";
import { frontendAuthService } from "@/services/frontendAuthService";
import { profileService } from "@/services/profileService";
import { 
  getHighResTwitterAvatar, 
  formatTwitterHandle,
  createXAvatarFilename,
} from "@/utils/utils";
import { AUTH_ACTIONS } from "@/constants";
import {
  getPendingSign,
  clearPendingSign,
  type PendingNominationSign,
} from "@/utils/pendingNominationSign";
import { setPendingPostSignEngage } from "@/utils/pendingPostSignEngage";
import { postPendingNominationSignature } from "@/utils/postPendingNominationSignature";

/**
 * Option 1: New users trying to deep login with X
 * Option 2: Shallow logged-in users trying to deep login with X
 */
type AwaitingEmailState = {
  pending: PendingNominationSign;
  firstName: string;
  lastName: string;
};

/**
 * MODULE-LEVEL, matching signin-with-google-callback.tsx's guard and for the
 * same proven reason: this page's mount effect has been observed running its
 * full body more than once for a single real sign-in round trip, reproduced
 * in a production build. `returnTo` is a destructive read, so a second
 * invocation falls back to `"/"` and its `router.push` wins the race — a fan
 * returning from anywhere other than the home page is dropped there with no
 * trace of where they were. See the Google callback for the fuller writeup;
 * both pages share the same effect-fires-more-than-once shape.
 */
let xCallbackRan = false;

/**
 * TEST-ONLY escape hatch, matching the Google callback's. Not imported by
 * any app code.
 */
export function __resetSigninWithXCallbackGuardForTests(): void {
  xCallbackRan = false;
}

export default function SigninWithXCallback() {
  const router = useRouter();
  const { authenticate, error: authError } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const supabase = frontendAuthService.getClient();
  const [awaitingEmail, setAwaitingEmail] = useState<AwaitingEmailState | null>(null);
  const [pendingEmailInput, setPendingEmailInput] = useState("");
  const [pendingEmailError, setPendingEmailError] = useState<string | null>(null);
  const [submittingPendingEmail, setSubmittingPendingEmail] = useState(false);

  useEffect(() => {
    if (xCallbackRan) return;
    xCallbackRan = true;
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

          const firstName = userData.user_metadata?.name?.split(" ")?.[0] ||
            userData.user_metadata?.preferred_username;
          const lastName = userData.user_metadata?.name?.split(" ")?.[1];
          
          // Get X profile image and get high-res version
          let twitterAvatarUrl = userData.user_metadata?.avatar_url;
          if (twitterAvatarUrl) {
            twitterAvatarUrl = getHighResTwitterAvatar(twitterAvatarUrl);
          }

          let fileName = "";
          
          // If we have an X avatar, download and store it
          if (twitterAvatarUrl) {
            try {
              // Generate a consistent filename based on X avatar URL
              fileName = createXAvatarFilename(twitterHandle, twitterAvatarUrl);
              
              // Check if the avatar already exists in storage
              const { data: fileList, error: listError } = await supabase
                .storage
                .from("avatars")
                .list("", {
                  search: fileName
                });
                
              const fileExists = fileList && fileList.length > 0 && fileList.some((file: any) => file.name === fileName);
              
              if (!fileExists) {
                // Download the image
                const imageResponse = await fetch(twitterAvatarUrl);
                const imageBlob = await imageResponse.blob();
                
                const avatarFile = new File([imageBlob], fileName, { type: imageBlob.type });
                
                // Upload using profileService
                const { error: uploadError } = await profileService.uploadAvatar(fileName, avatarFile);
                  
                if (uploadError) {
                  console.error("Error uploading Twitter profile image:", uploadError);
                }
              }
            } catch (imgError) {
              console.error("Error processing Twitter profile image:", imgError);
            }
          }

          // Check if a profile already exists and whether it already had an X handle
          let existingProfileHadXHandle = false;
          try {
            const { data: existingProfiles } = await supabase
              .from("profiles")
              .select("id,x_handle,email,supabase_user_id")
              .or(`supabase_user_id.eq.${userData.id},email.eq.${userData.email ?? ""}`)
              .limit(1);
            if (existingProfiles && existingProfiles.length > 0) {
              existingProfileHadXHandle = !!existingProfiles[0].x_handle;
            }
          } catch (lookupErr) {
            console.error("Profile lookup before auth failed:", lookupErr);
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

          // If the user landed here by clicking "Sign petition with X" on a
          // nomination page, resume that signing intent now using the
          // OAuth-provided email/name. Otherwise fall through to the existing
          // returnTo behaviour.
          const pending = getPendingSign();
          if (pending) {
            const email = userData.email;
            if (!email) {
              setAwaitingEmail({
                pending,
                firstName: firstName ?? "",
                lastName: lastName ?? "",
              });
              return;
            }
            await postPendingNominationSignature(
              pending,
              {
                first_name: firstName ?? "",
                last_name: lastName ?? "",
                email,
              }
            );
            clearPendingSign();
            setPendingPostSignEngage({
              podcastId: pending.podcastId,
              xHandle: pending.xHandle,
            });
            // REPLACE, not push — see the Google callback's identical
            // comment: a plain Back navigation is a popstate on the SAME
            // document, so the mount-once guard never gets a chance to fire
            // again and the page would otherwise be stuck on "Completing
            // your sign-in" forever.
            router.replace(pending.returnTo);
            return;
          }

          // Get return URL or default to home
          const returnTo = localStorage.getItem("returnTo") || "/";
          localStorage.removeItem("returnTo");

          // Add auth=x if:
          // - There was no existing profile (we couldn't find it), or
          // - Existing profile existed but did NOT have an X handle (first-time X signup for that profile)
          const shouldAppendAuthParam = !existingProfileHadXHandle;

          const url = new URL(returnTo, window.location.origin);
          if (shouldAppendAuthParam) {
            url.searchParams.set("auth", "x");
          }

          router.replace(url.pathname + url.search);
        } else {
          setError("No session found after authentication");
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Authentication failed";
        console.error("Auth callback error:", err);
        setError(errorMessage);
      }
    };

    handleAuthCallback();
  }, []);

  const handlePendingEmailSubmit = async (e: React.FormEvent) => {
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
      await postPendingNominationSignature(
        awaitingEmail.pending,
        {
          first_name: awaitingEmail.firstName,
          last_name: awaitingEmail.lastName,
          email: trimmed,
        }
      );
      clearPendingSign();
      setPendingPostSignEngage({
        podcastId: awaitingEmail.pending.podcastId,
        xHandle: awaitingEmail.pending.xHandle,
      });
      router.replace(awaitingEmail.pending.returnTo);
    } catch (err) {
      setPendingEmailError(
        err instanceof Error ? err.message : "Couldn't complete your signature."
      );
    } finally {
      setSubmittingPendingEmail(false);
    }
  };

  if (error || authError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <div className="text-center">
          <h2 className="text-2xl font-bold mb-4 text-red-500">Authentication Error</h2>
          <div className="text-muted-foreground mb-6">
            {error && <p className="mb-2">{error}</p>}
            {authError && <p>{authError}</p>}
          </div>
          <button
            onClick={() => router.replace("/")}
            className="px-4 py-2 bg-primary text-white rounded-md"
          >
            Return to Home
          </button>
        </div>
      </div>
    );
  }

  if (awaitingEmail) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen px-6">
        <form
          onSubmit={handlePendingEmailSubmit}
          className="w-full max-w-sm space-y-4"
          aria-labelledby="pending-email-heading"
        >
          <h2 id="pending-email-heading" className="text-xl font-bold text-center">
            Add your email to complete signing
          </h2>
          <p className="text-sm text-muted-foreground text-center">
            X didn&apos;t share an email address with us. We&apos;ll attach this to
            your signature so we can confirm it&apos;s real.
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

  return (
    <div className="flex flex-col items-center justify-center min-h-screen">
      <ReloadIcon className="h-10 w-10 animate-spin mb-4" />
      <div className="text-center">
        <h2 className="text-2xl font-bold mb-4">Completing your sign-in</h2>
        <p className="text-muted-foreground">Please wait while we finish the authentication process.</p>
      </div>
    </div>
  );
}
