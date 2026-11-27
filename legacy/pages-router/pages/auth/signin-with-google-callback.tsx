import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { dispatchAuthStateChange } from "@/utils/authEvents";
import useAuth from "@/hooks/useAuth";
import { ReloadIcon } from "@radix-ui/react-icons";
import { getUserInfo, StoredUserInfo } from "@/utils/userStorage";
import { frontendAuthService } from "@/services/frontendAuthService";
import { profileService } from "@/services/profileService";
import { captureEvent } from "@/utils/analytics";
import { AUTH_ACTIONS } from "@/constants";
import type { User } from "@supabase/supabase-js";
import { isUserNew } from "@/utils/auth";
import { getPendingSign, clearPendingSign } from "@/utils/pendingNominationSign";
import { setPendingPostSignEngage } from "@/utils/pendingPostSignEngage";
import { postPendingNominationSignature } from "@/utils/postPendingNominationSignature";

/**
 * MODULE-LEVEL, not a `useRef`: this page's mount effect has been observed
 * running its full body more than once for a single real sign-in round trip
 * — reproduced in a `next build` + `next start` production run, not a dev-
 * mode artifact, and confirmed by the network trace (two separate
 * `router.push` data-fetches, to two different destinations, from one
 * callback visit). Whether that is one component instance whose effect
 * re-fires or two instances mounting in the same pass, a per-component
 * `useRef` guard is not provably safe against BOTH shapes — a fresh instance
 * gets a fresh ref. A module-scoped flag is shared across every instance
 * that shares this module, which is every instance in the same page load; a
 * genuine new page load re-evaluates the module and resets it.
 *
 * WHY THIS MATTERS BEYOND NOMINATE: `returnTo` in localStorage is a
 * destructive read-then-clear, so a second invocation silently falls back to
 * `"/"` — the second `router.push` wins the race (it starts after the
 * first), so a fan returning from a deep page (e.g. `/nominate`, a
 * nomination page, anywhere that is not itself resilient to landing on the
 * wrong route) is dropped on the home page with no trace of where they were.
 * The second invocation also re-POSTs to `/api/v2/auth` and re-fires
 * `auth_v1:google_signin_success` — a duplicate analytics event and a wasted
 * request on every Google sign-in, independent of nominate entirely.
 */
let googleCallbackRan = false;

/**
 * TEST-ONLY escape hatch. `googleCallbackRan` is deliberately module-scoped
 * (see above) so it survives across however many instances mount in one real
 * page load — but a jest file that renders this component more than once
 * (one `it()` per scenario, same module instance for the whole file) needs a
 * way back to a clean slate between tests. Not imported by any app code.
 */
export function __resetSignInWithGoogleCallbackGuardForTests(): void {
  googleCallbackRan = false;
}

/**
 * New users signing in with Google
 */
export default function SignInWithGoogleCallback() {
  const router = useRouter();
  const supabase = frontendAuthService.getClient();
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
          const userData: User = data.session.user;

          if (!userData) {
            throw new Error("Failed to get Google user data");
          }

          const email = userData.email;
          const firstName = userData.user_metadata?.full_name?.split(" ")[0] || userData.user_metadata?.name?.split(" ")[0] || "";
          const lastName = userData.user_metadata?.full_name?.split(" ").slice(1).join(" ") || userData.user_metadata?.name?.split(" ").slice(1).join(" ") || "";
          const avatarUrl = userData.user_metadata?.avatar_url || userData.user_metadata?.picture;
          
          if (!email) {
            throw new Error("Could not retrieve email from Google authentication data");
          }
          
          let fileName = "";
          
          // TODO: Uncomment when ready to implement Google avatar upload
          // // If we have a Google avatar, download and store it
          // if (avatarUrl) {
          //   try {
          //     // Generate a consistent filename based on user ID
          //     const fileExtension = avatarUrl.includes('.jpg') || avatarUrl.includes('jpeg') ? 'jpg' : 'png';
          //     fileName = `google_${userData.id.substring(0, 8)}_${Date.now()}.${fileExtension}`;
          //     
          //     // Check if the avatar already exists in storage
          //     const { data: fileList, error: listError } = await supabase
          //       .storage
          //       .from("avatars")
          //       .list("", {
          //         search: fileName
          //       });
          //       
          //     const fileExists = fileList && fileList.length > 0 && fileList.some((file: any) => file.name === fileName);
          //     
          //     if (!fileExists) {                
          //       const proxyUrl = `/api/v2/image-proxy?url=${encodeURIComponent(avatarUrl)}`; // prevent CORS issues
          //       const imageResponse = await fetch(proxyUrl);          
          //       const imageBlob = await imageResponse.blob();
          //       
          //       // Create a file from the blob
          //       const avatarFile = new File([imageBlob], fileName, { type: imageBlob.type });
          //       
          //       // Upload using profileService
          //       const { error: uploadError } = await profileService.uploadAvatar(fileName, avatarFile);
          //         
          //       if (uploadError) {
          //         console.error("Error uploading Google profile image:", uploadError);
          //         fileName = ""; // Clear filename if upload failed
          //       }
          //     }
          //   } catch (imgError) {
          //     console.error("Error processing Google profile image:", imgError);
          //     fileName = ""; // Clear filename on error
          //   }
          // }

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

          // Track successful Google sign-in
          const isNewUser = isUserNew(userData);
          captureEvent("auth_v1:google_signin_success", {
            action: AUTH_ACTIONS.DEEP_LOGIN_GOOGLE,
            is_signup: isNewUser,
            user_id: result.id,
            auth_method: "google_oauth",
            source: "google_signin_callback"
          });

          dispatchAuthStateChange(true);

          // If the user landed here by clicking "Sign petition with Google" on a
          // nomination page, resume that signing intent now. Google always
          // returns an email (we threw above if missing), so no inline-email
          // fallback is needed — unlike the X callback.
          const pending = getPendingSign();
          if (pending) {
            await postPendingNominationSignature(
              pending,
              { first_name: firstName, last_name: lastName, email }
            );
            clearPendingSign();
            setPendingPostSignEngage({
              podcastId: pending.podcastId,
              xHandle: pending.xHandle,
            });
            // REPLACE, not push: this callback must never be a history entry
            // a fan can land back on with Back — the mount-once guard above
            // makes a second effect run inert, but a plain BACK NAVIGATION is
            // a popstate on the SAME document, so the effect never re-fires
            // at all and the page is stuck on "Completing sign-in" forever.
            router.replace(pending.returnTo);
            return;
          }

          // Redirect back to the original page
          const returnTo = localStorage.getItem("returnTo") || "/";
          localStorage.removeItem("returnTo");

          if (isNewUser) {
            // New user - redirect with auth param to trigger onboarding
            const url = new URL(returnTo, window.location.origin);
            url.searchParams.set("auth", "google");
            router.replace(url.pathname + url.search);
          } else {
            // Existing user - redirect without auth param (no onboarding needed)
            router.replace(returnTo);
          }
        } else {
          setError("No session found after Google authentication");
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Google sign-in failed";
        console.error("Google sign-in error:", err);
        setError(errorMessage);
      }
    };

    handleSignInCallback();
  }, []);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <div className="text-center">
          <h2 className="text-2xl font-bold mb-4 text-red-500">Google Sign-In Error</h2>
          <div className="text-muted-foreground mb-6">
            <p className="mb-2">{error}</p>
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

  return (
    <div className="flex flex-col items-center justify-center min-h-screen">
      <ReloadIcon className="h-10 w-10 animate-spin mb-4" />
      <div className="text-center">
        <h2 className="text-2xl font-bold mb-4">Completing sign-in</h2>
        <p className="text-muted-foreground">Please wait while we finish the sign-in process.</p>
      </div>
    </div>
  );
}

