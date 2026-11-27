import { useState } from "react";
import { saveUserInfo } from "@/utils/userStorage";
import { getAvatarImageUrl } from "@/utils/utils";
import { getFEAccessToken } from "@/utils/auth";


interface ProfileData {
  id: string;
  email: string;
  supabase_user_id?: string;
  x_handle: string;
  image_url?: string;
}

async function updateXHandle(url: string, { arg }: { arg: { accessToken: string; data: ProfileData } }) {
  const { data: profileData, accessToken } = arg;
  
  const response = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${accessToken}`
    },
    body: JSON.stringify(profileData),
  });

  const responseData = await response.json();

  if (!responseData.success) {
    throw new Error(responseData.message || responseData.error || "Authentication failed");
  }

  return responseData;
}

/**
 * Hook for handling authentication with the API
 * Returns functions to authenticate users and manage profile data
 */
const useProfile = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // /**
  //  * Authenticates a user with the API
  //  * If supabase_user_id is provided, it will link the profile to Supabase
  //  */
  const linkTwitter = async (userData: ProfileData) => {
    setIsLoading(true);
    setError(null);

    try {
      const accessToken = await getFEAccessToken();
      const result = await updateXHandle("/api/v2/profiles", { arg: { accessToken, data: userData } });

      if (result.success && result.data) {
        saveUserInfo({
          id: result.data.id,
          email: result.data.email,
          x_handle: result.data.x_handle,
          supabase_user_id: result.data.supabase_user_id,
          dynamic_user_id: result.data.dynamic_user_id,
          first_name: result.data.first_name,
          last_name: result.data.last_name,
          username: result.data.username,
          image_url: getAvatarImageUrl(result.data.image_url) ?? undefined,
          created_at: new Date(result.data.created_at).getTime(),
        });

        return result.data;
      }
      return null;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Authentication failed";
      setError(errorMessage);
      console.error("Authentication error:", err);
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  // /**
  //  * Update user profile data and local storage
  //  * @param userData - Updated user data
  //  */
  // const updateProfile = async (userData: Partial<AuthData>): Promise<boolean> => {
  //   if (!userData.email) {
  //     setError("Email is required for profile updates");
  //     return false;
  //   }

  //   setIsLoading(true);
  //   setError(null);

  //   try {
  //     const result = await trigger(userData as AuthData);

  //     if (result.success && result.data) {
  //       // Update local storage with new data
  //       updateUserInfo({
  //         id: result.data.id,
  //         email: userData.email,
  //         first_name: userData.first_name,
  //         last_name: userData.last_name,
  //         image_url: result.data.image_url,
  //       });
        
  //       return true;
  //     }
  //     return false;
  //   } catch (err) {
  //     const errorMessage = err instanceof Error ? err.message : "Failed to update profile";
  //     setError(errorMessage);
  //     console.error("Profile update error:", err);
  //     return false;
  //   } finally {
  //     setIsLoading(false);
  //   }
  // };

  return {
    linkTwitter,
    // updateProfile,
    isLoading,
    error,
  };
};

export default useProfile;
