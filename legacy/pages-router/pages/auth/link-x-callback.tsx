import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { dispatchAuthStateChange } from "@/utils/authEvents";
import useProfile from "@/hooks/useProfile";
import { ReloadIcon } from "@radix-ui/react-icons";
import { getUserInfo, StoredUserInfo } from "@/utils/userStorage";
import { frontendAuthService } from "@/services/frontendAuthService";
import { profileService } from "@/services/profileService";
import { getHighResTwitterAvatar, formatTwitterHandle, createXAvatarFilename } from "@/utils/utils";
import { captureEvent } from "@/utils/analytics";
import { AUTH_ACTIONS } from "@/constants";

/**
 * An already deep logged-in user wants to link their Twitter account
 */
export default function LinkXCallback() {
  const router = useRouter();
  const supabase = frontendAuthService.getClient();
  const { linkTwitter, error: linkError } = useProfile();
  const [error, setError] = useState<string | null>(null);
  
  
  useEffect(() => {
    const handleLinkCallback = async () => {
      try {
        // Get current user info from local storage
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
          
          // Get Twitter profile image and convert to high-res version
          let twitterAvatarUrl = userData.user_metadata?.avatar_url;
          if (twitterAvatarUrl) {
            twitterAvatarUrl = getHighResTwitterAvatar(twitterAvatarUrl);
          }
          
          let fileName = "";
          
          // If we have a Twitter avatar, download and store it
          if (twitterAvatarUrl) {
            try {
              // Generate a consistent filename based on Twitter avatar URL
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
                const proxyUrl = `/api/v2/image-proxy?url=${encodeURIComponent(twitterAvatarUrl)}`; // prevent CORS issues
                const imageResponse = await fetch(proxyUrl);          
                const imageBlob = await imageResponse.blob();
                
                // Create a file from the blob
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

          // LINKING FLOW - Call the API with both ID and Twitter handle to link accounts
          // This passes both the user's existing ID and the Twitter handle to link
          const result = await linkTwitter({
            id: userInfo.id,
            email: userData.email,            
            x_handle: twitterHandle,
            supabase_user_id: userData.id,
            image_url: fileName,
          });

          if (!result) {
            throw new Error("Failed to link Twitter account");
          }

          // Track successful X account linking
          captureEvent("auth_v1:x_link_success", {
            action: AUTH_ACTIONS.SHALLOW_TO_DEEP_X,
            x_handle: twitterHandle,
            is_signup: false,
            user_id: userInfo.id,
            auth_method: "x_oauth",
            source: "x_link_callback"
          });

          dispatchAuthStateChange(true);
          
          // Redirect back to the original page, always adding ?auth=x for linking flow
          const returnTo = localStorage.getItem("returnTo") || "/me";
          localStorage.removeItem("returnTo");
          const url = new URL(returnTo, window.location.origin);
          url.searchParams.set("auth", "x");
          router.push(url.pathname + url.search);
        } else {
          setError("No session found after Twitter authentication");
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Twitter account linking failed";
        console.error("Twitter linking error:", err);
        setError(errorMessage);
      }
    };

    handleLinkCallback();
  }, []);

  if (error || linkError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen">
        <div className="text-center">
          <h2 className="text-2xl font-bold mb-4 text-red-500">Twitter Linking Error</h2>
          <div className="text-muted-foreground mb-6">
            {error && <p className="mb-2">{error}</p>}
            {linkError && <p>{linkError}</p>}
          </div>
          <button
            onClick={() => router.push("/me")}
            className="px-4 py-2 bg-primary text-white rounded-md"
          >
            Return to Profile
          </button>
        </div>
      </div>
    );
  }

  
  return (
    <div className="flex flex-col items-center justify-center min-h-screen">
      <ReloadIcon className="h-10 w-10 animate-spin mb-4" />
      <div className="text-center">
        <h2 className="text-2xl font-bold mb-4">Completing linking</h2>
        <p className="text-muted-foreground">Please wait while we finish the linking process.</p>
      </div>
    </div>
  );
} 
