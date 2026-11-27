// reserved for future use

import { useState, useEffect, useCallback, useRef } from "react";
import { frontendAuthService } from "@/services/frontendAuthService";
import { AUTH_STATE_CHANGED_EVENT } from "@/utils/authEvents";
import { getCustomSessionToken } from "@/utils/userStorage";
import { useAuthState } from "@/hooks/useAuthState";

/**
 * Custom hook to get the appropriate access token for API calls
 * Returns Supabase session access token if available, otherwise returns custom token
 * @returns Object containing the access token and loading state
 */
export function useAccessToken() {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isClient, setIsClient] = useState<boolean>(false);
  
  const { userInfo } = useAuthState();
  
  // Ref to track if token update is in progress
  const isUpdatingRef = useRef<boolean>(false);
  
  // Set client flag on mount
  useEffect(() => {
    setIsClient(true);
  }, []);
  
  const updateAccessToken = useCallback(async () => {
    // Only run on client side
    if (!isClient) {
      setIsLoading(false);
      return;
    }

    // Prevent concurrent calls
    if (isUpdatingRef.current) {
      return;
    }

    isUpdatingRef.current = true;
    setIsLoading(true);
    setError(null);

    try {
      // Try to get Supabase session first
      const { data, error: sessionError } = await frontendAuthService.getSession();
      const supabaseAccessToken = data?.session?.access_token;

      // If we have a valid Supabase session, use it
      if (!sessionError && supabaseAccessToken) {
        setAccessToken(supabaseAccessToken);
        setIsLoading(false);
        return;
      }

      // If no Supabase session, try to get custom session token
      const customToken = await getCustomSessionToken(userInfo?.email);
      if (customToken) {
        setAccessToken(customToken);
      } else {
        // No authentication available
        setAccessToken(null);
      }
    } catch (err) {
      console.error("Error getting access token:", err);
      setError(err instanceof Error ? err.message : "Failed to get access token");
      setAccessToken(null);
    } finally {
      setIsLoading(false);
      isUpdatingRef.current = false;
    }
  }, [userInfo?.email, isClient]);

  useEffect(() => {
    updateAccessToken();
  }, [updateAccessToken]);

  // Listen for auth state changes to refresh token
  useEffect(() => {
    // Only add event listeners on client side
    if (!isClient) return;
    
    const handleAuthStateChange = () => {
      updateAccessToken();
    };

    // Listen for auth state changes
    if (typeof window !== "undefined") {
      window.addEventListener(AUTH_STATE_CHANGED_EVENT, handleAuthStateChange);
      
      // Listen for localStorage changes (for cross-tab sync)
      const handleStorageChange = (e: StorageEvent) => {
        if (e.key === "userInfo" || e.key?.includes("supabase")) {
          updateAccessToken();
        }
      };
      window.addEventListener("storage", handleStorageChange);

      return () => {
        window.removeEventListener(AUTH_STATE_CHANGED_EVENT, handleAuthStateChange);
        window.removeEventListener("storage", handleStorageChange);
      };
    }
  }, [updateAccessToken, isClient]);

  return {
    accessToken,
    isLoading,
    error,
    refreshToken: updateAccessToken
  };
} 
