"use client";

import { useEffect, useState } from "react";
import { dispatchAuthStateChange } from "@/utils/authEvents";
import { getUserInfo, saveUserInfo, type StoredUserInfo } from "@/utils/userStorage";
import { frontendAuthService } from "@/services/frontendAuthService";
import { uploadAvatar } from "@/lib/storage/avatarUpload";
import { getAvatarImageUrl, getHighResTwitterAvatar, formatTwitterHandle, createXAvatarFilename } from "@/utils/utils";
import { linkXAccount } from "@/app/_shared/auth/actions";
import { leaveCallback, takeReturnTo, withAuthParam } from "../_lib/returnTo";
import { optimizedImageSrc } from "@/lib/images/renderable";
import { CallbackError, CallbackPending } from "./CallbackScreens";

/**
 * Module-level guard, like the sign-in callbacks'. The Pages link callback has
 * none; here a second run (React's dev double-effect, or a second instance)
 * would PUT `/api/v2/profiles` twice, fire `x_link_success` twice and spend
 * `returnTo`, so it gets the same one.
 */
let linkCallbackRan = false;

/** TEST-ONLY: reset the module guard between renders in one jest file. */
export function __resetLinkXCallbackGuardForTests(): void {
  linkCallbackRan = false;
}

/**
 * /auth/link-x-callback — Supabase's X OAuth `redirectTo` when a signed-in user
 * connects X (`useTwitter().linkTwitter()`, from settings). The body of
 * `pages/auth/link-x-callback.tsx`, unchanged except for how it leaves
 * (`leaveCallback`, a full navigation — see `_lib/returnTo.ts`).
 */
export function LinkXCallback() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (linkCallbackRan) return;
    linkCallbackRan = true;
    const supabase = frontendAuthService.getClient();
    const handleLinkCallback = async () => {
      try {
        const userInfo: StoredUserInfo | null = getUserInfo();

        if (!userInfo || !userInfo.id) {
          throw new Error("You must be logged in to link a Twitter account. Please sign in first.");
        }

        const { data, error: sessionError } = await frontendAuthService.getSession();

        if (sessionError) {
          throw new Error(sessionError.message);
        }

        if (data.session) {
          const userData = data.session.user;

          if (!userData) {
            throw new Error("Failed to get Twitter user data");
          }

          const twitterHandle = formatTwitterHandle(userData.user_metadata?.user_name);

          if (!twitterHandle) {
            throw new Error("Could not retrieve Twitter handle from authentication data");
          }

          let twitterAvatarUrl = userData.user_metadata?.avatar_url;
          if (twitterAvatarUrl) {
            twitterAvatarUrl = getHighResTwitterAvatar(twitterAvatarUrl);
          }

          let fileName = "";

          // Store the X avatar once, fetched same-origin through Next's image optimizer (CORS).
          if (twitterAvatarUrl) {
            try {
              fileName = createXAvatarFilename(twitterHandle, twitterAvatarUrl);

              const { data: fileList } = await supabase.storage.from("avatars").list("", { search: fileName });

              const fileExists = fileList && fileList.length > 0 && fileList.some((file: { name: string }) => file.name === fileName);

              if (!fileExists) {
                const imageResponse = await fetch(optimizedImageSrc(twitterAvatarUrl, 480));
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

          // Link: the signed-in profile (the identity cookie) takes the X account Supabase verified
          // (`linkXAccount`, captured on the server).
          const linked = await linkXAccount(data.session.access_token, { image_url: fileName || undefined });
          if (!linked.success) {
            throw new Error(linked.message || "Failed to link Twitter account");
          }
          const result = linked.data.profile;
          saveUserInfo({
            id: result.id,
            email: result.email ?? undefined,
            x_handle: result.x_handle ?? undefined,
            supabase_user_id: result.supabase_user_id ?? undefined,
            dynamic_user_id: result.dynamic_user_id ?? undefined,
            first_name: result.first_name ?? undefined,
            last_name: result.last_name ?? undefined,
            username: result.username ?? undefined,
            image_url: getAvatarImageUrl(result.image_url) ?? undefined,
            created_at: result.created_at ? new Date(result.created_at).getTime() : Date.now(),
          });

          dispatchAuthStateChange(true);

          // Back to where the link started, always with `?auth=x`.
          leaveCallback(withAuthParam(takeReturnTo("/home"), "x", window.location.origin));
        } else {
          setError("No session found after Twitter authentication");
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Twitter account linking failed";
        console.error("Twitter linking error:", err);
        setError(errorMessage);
      }
    };

    void handleLinkCallback();
  }, []);

  if (error) {
    return (
      <CallbackError
        title="Twitter Linking Error"
        messages={[error]}
        action="Return to Profile"
        onAction={() => leaveCallback("/home", "push")}
      />
    );
  }

  return <CallbackPending title="Completing linking" body="Please wait while we finish the linking process." />;
}
