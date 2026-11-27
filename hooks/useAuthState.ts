import { useState, useEffect, useCallback } from "react";
import { isUserSignedIn, getUserInfo, StoredUserInfo } from "@/utils/userStorage";
import { AUTH_STATE_CHANGED_EVENT } from "@/utils/authEvents";

/**
 * Custom hook to track authentication state across the application
 * @returns An object with current auth state and user info
 */
export function useAuthState() {
  const [userSignedIn, setUserSignedIn] = useState<boolean>(false);
  const [userInfo, setUserInfo] = useState<StoredUserInfo | null>(null);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);

  const updateAuthState = useCallback(() => {
    setUserSignedIn(isUserSignedIn());
    setUserInfo(getUserInfo());
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    // Listen for auth state changes
    window.addEventListener(AUTH_STATE_CHANGED_EVENT, updateAuthState);

    // Listen for localStorage changes (for cross-tab sync)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "userInfo") {
        updateAuthState();
      }
    };
    window.addEventListener("storage", handleStorageChange);

    // No hint backfill from the stored user: it outlives the session, and a hint written from it
    // would paint the signed-in layout for a signed-out visitor. `ViewerProvider` repairs a missing
    // hint after the session answers (utils/authHint.ts).

    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot read of browser storage after mount; the first render must equal the server HTML (signed out)
    updateAuthState();

    return () => {
      window.removeEventListener(AUTH_STATE_CHANGED_EVENT, updateAuthState);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [updateAuthState]);

  return { userSignedIn, userInfo, isLoaded };
} 
