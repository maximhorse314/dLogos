/**
 * User storage utilities for managing user data in browser storage
 */
import { dispatchAuthStateChange } from "@/utils/authEvents";
import { clearSignedInCookie } from "@/utils/authCookie";

// Types for stored user data
export interface StoredUserInfo {
  id: string;
  email?: string;
  supabase_user_id?: string;
  dynamic_user_id?: string;
  created_at: number;
  first_name?: string;
  last_name?: string;
  image_url?: string;
  x_handle?: string;
  username?: string;
  wallet_address?: string;
}

export type AuthLevel = "none" | "shallow" | "deep";

/**
 * Derives the user's auth level from their stored info.
 * - 'deep' if they have a Supabase or Dynamic user id (full account)
 * - 'shallow' if they only have an email (email-only signup)
 * - 'none' if no userInfo / no email
 */
export function getAuthLevel(userInfo: StoredUserInfo | null | undefined): AuthLevel {
  if (!userInfo) return "none";
  if (userInfo.supabase_user_id || userInfo.dynamic_user_id) return "deep";
  if (userInfo.email) return "shallow";
  return "none";
}

/**
 * True if `actual` satisfies (>=) `required`. Deep covers shallow.
 * `required = false` means "no auth required" — always true.
 */
export function satisfiesAuthLevel(
  actual: AuthLevel,
  required: AuthLevel | false,
): boolean {
  if (required === false) return true;
  if (required === "none") return true;
  if (required === "shallow") return actual === "shallow" || actual === "deep";
  if (required === "deep") return actual === "deep";
  // Defensive: unreachable under the type, but guards against invalid runtime values from JS callers.
  return false;
}

// Storage keys
const STORAGE_KEYS = {
  USER_INFO: "userInfo",
  DYNAMIC_USER_ID: "dynamicUserId",
  CUSTOM_SESSION: "customSession",
} as const;

// Custom session interface
export interface CustomSession {
  email?: string; // shallow login
  dynamic_user_id?: string; // deep login
  access_token: string;
  expires_at: number;
}

/**
 * Check if localStorage is available (client-side)
 */
const isLocalStorageAvailable = (): boolean => {
  return typeof window !== "undefined" && typeof localStorage !== "undefined";
};

/**
 * Saves user information to local storage
 * @param userInfo - User data to store
 * @returns boolean indicating if the operation succeeded
 */
export const saveUserInfo = (userInfo: StoredUserInfo): boolean => {
  try {
    if (!isLocalStorageAvailable()) {
      console.warn("localStorage not available (SSR)");
      return false;
    }

    if (
      !userInfo.id ||
      (!userInfo.email && !userInfo.dynamic_user_id)
    ) {
      console.warn("Attempted to save incomplete user info");
      return false;
    }
    
    localStorage.setItem(
      STORAGE_KEYS.USER_INFO,
      JSON.stringify({
        ...userInfo,
        created_at: userInfo.created_at || Date.now()
      })
    );

    // The signed-in hint is not written here: the sign-in's server answer set it beside the identity
    // cookie, with the same lifetime (utils/authHint.ts).

    // Force the dispatch — a save is the canonical "critical" auth change
    // (login, refresh of profile fields). Without `forced=true` the 200ms
    // throttle in dispatchAuthStateChange can silently drop the event when
    // anything else (page-load auth check, SWR refresh) dispatched recently,
    // leaving every `useAuthState` consumer stuck on stale userInfo until
    // the next mount.
    dispatchAuthStateChange(true);

    return true;
  } catch (error) {
    console.error("Failed to save user info:", error);
    return false;
  }
};

/**
 * Retrieves user information from local storage
 * @returns The user information or null if not found
 */
export const getUserInfo = (): StoredUserInfo | null => {
  try {
    if (!isLocalStorageAvailable()) {
      return null;
    }
    
    const data = localStorage.getItem(STORAGE_KEYS.USER_INFO);
    if (!data) return null;
    
    const parsedData = JSON.parse(data) as StoredUserInfo;
    
    // Validate required fields
    if (!parsedData.id || 
      (!parsedData.email && !parsedData.dynamic_user_id)
    ) {
      console.warn("Invalid user data in storage");
      return null;
    }
    
    return parsedData;
  } catch (error) {
    console.error("Failed to retrieve user info:", error);
    return null;
  }
};

/**
 * Saves dynamic user id to local storage
 * @param token - The dynamic user id
 */
export const saveDynamicUserId = (dynamicUserId: string): boolean => {
  try {
    if (!isLocalStorageAvailable()) {
      console.warn("localStorage not available (SSR)");
      return false;
    }
    
    if (!dynamicUserId) return false;
    localStorage.setItem(STORAGE_KEYS.DYNAMIC_USER_ID, dynamicUserId);
    return true;
  } catch (error) {
    console.error("Failed to save dynamic user id:", error);
    return false;
  }
};

/**
 * Retrieves dynamic user id from local storage
 * @returns The dynamic user id or null if not found
 */
export const getDynamicUserId = (): string | null => {
  try {
    if (!isLocalStorageAvailable()) {
      return null;
    }
    
    return localStorage.getItem(STORAGE_KEYS.DYNAMIC_USER_ID);
  } catch (error) {
    console.error("Failed to retrieve dynamic user id:", error);
    return null;
  }
};

/**
 * Clears dynamic user id from local storage
 */
export const clearDynamicUserId = (): void => {
  try {
    if (!isLocalStorageAvailable()) {
      return;
    }
    
    localStorage.removeItem(STORAGE_KEYS.DYNAMIC_USER_ID);
  } catch (error) {
    console.error("Failed to clear dynamic user id:", error);
  }
};

/**
 * Clears all user data from storage during logout
 */
export const clearUserData = (): void => {
  try {
    if (!isLocalStorageAvailable()) {
      return;
    }
    
    localStorage.removeItem(STORAGE_KEYS.USER_INFO);
    localStorage.removeItem(STORAGE_KEYS.DYNAMIC_USER_ID);
    localStorage.removeItem(STORAGE_KEYS.CUSTOM_SESSION);

    clearSignedInCookie();

    dispatchAuthStateChange();
  } catch (error) {
    console.error("Failed to clear user data:", error);
  }
};

/**
 * Checks if user is signed in based on stored data
 * @returns boolean indicating if user is signed in
 */
export const isUserSignedIn = (): boolean => {
  return !!getUserInfo();
};

/**
 * Gets user email from storage
 * @returns The user"s email or null if not available
 */
export const getUserEmail = (): string | null => {
  const userInfo = getUserInfo();
  return userInfo?.email || null;
};

/**
 * Updates existing user information in local storage
 * @param updates - Partial user data to update
 * @returns boolean indicating if the operation succeeded
 */
export const updateUserInfo = (updates: Partial<StoredUserInfo>): boolean => {
  try {
    if (!isLocalStorageAvailable()) {
      console.warn("localStorage not available (SSR)");
      return false;
    }
    
    // Get existing user info
    const existingInfo = getUserInfo();
    if (!existingInfo) {
      console.warn("Cannot update user info: No existing user found in storage");
      return false;
    }
    
    // Merge with updates
    const updatedInfo: StoredUserInfo = {
      ...existingInfo,
      ...updates,
      id: updates.id || existingInfo.id,
      created_at: updates.created_at || existingInfo.created_at
    };
    
    const result = saveUserInfo(updatedInfo);
    
    return result;
  } catch (error) {
    console.error("Failed to update user info:", error);
    return false;
  }
};

/**
 * Helper to extract token expiry
 */
function getTokenExpiry(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return (payload.exp || 0) * 1000;
  } catch {
    return Date.now() + (60 * 60 * 1000); // Default 1 hour
  }
}

/**
 * Fetches the browser's API token. The server signs it for the identity cookie only
 * (`services/auth` `mintSessionToken`); the arguments say only that someone is signed in here.
 * Signed out (401) is an answer, not an error: null.
 */
export async function createCustomSession(email?: string, dynamicUserId?: string): Promise<string | null> {
  // Filter out empty strings and undefined/null values
  const validEmail = email && email.trim() !== "" ? email : undefined;
  const validDynamicUserId = dynamicUserId && dynamicUserId.trim() !== "" ? dynamicUserId : undefined;
  
  // Return null only if both are invalid
  if (!validEmail && !validDynamicUserId) {
    return null;
  }

  try {
    if (!isLocalStorageAvailable()) {
      console.warn("localStorage not available (SSR)");
      return null;
    }
    
    const response = await fetch("/api/v2/generate-jwt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (response.status === 401) return null;

    const result = await response.json();
    
    if (!result.success || !result.data?.access_token) {
      throw new Error("Failed to generate access token");
    }

    const accessToken = result.data.access_token;
    const expiresAt = getTokenExpiry(accessToken);
    
    const session: CustomSession = {
      email: validEmail,
      dynamic_user_id: validDynamicUserId,
      access_token: accessToken,
      expires_at: expiresAt
    };

    localStorage.setItem(STORAGE_KEYS.CUSTOM_SESSION, JSON.stringify(session));
    return accessToken;
  } catch (error) {
    console.error("Error creating custom session:", error);
    return null;
  }
}

/**
 * Get custom session token with automatic refresh
 * Handles all custom session logic: get from storage, check expiry, refresh/create if needed
 * @param email - Email for session creation/refresh
 * @param dynamicUserId - Dynamic user ID for session creation/refresh
 * @returns Access token or null
 */
export async function getCustomSessionToken(email?: string, dynamicUserId?: string): Promise<string | null> {
  try {
    if (!isLocalStorageAvailable()) {
      return null;
    }
    
    // Filter out empty strings and undefined/null values
    const validEmail = email && email.trim() !== "" ? email : undefined;
    const validDynamicUserId = dynamicUserId && dynamicUserId.trim() !== "" ? dynamicUserId : undefined;
    
    // Get session from local storage
    const data = localStorage.getItem(STORAGE_KEYS.CUSTOM_SESSION);
    
    // If no session data, try to create new one with params
    if (!data) {
      // If both params are invalid, return null
      if (!validEmail && !validDynamicUserId) {
        return null;
      }
      // Create new session
      return await createCustomSession(validEmail, validDynamicUserId);
    }
    
    const session: CustomSession = JSON.parse(data);
    
    // Check if expired (5 minutes threshold for refresh)
    const refreshThreshold = 5 * 60 * 1000;
    const isExpired = Date.now() >= session.expires_at;
    const needsRefresh = Date.now() >= (session.expires_at - refreshThreshold);
    
    // If expired or needs refresh
    if (isExpired || needsRefresh) {
      // If both are invalid, return null
      if (!validEmail && !validDynamicUserId) {
        clearCustomSession();
        return null;
      }
      
      // Create new session
      return await createCustomSession(validEmail, validDynamicUserId);
    }
    
    // Return current valid token
    return session.access_token;
  } catch {
    return null;
  }
}

/**
 * Clear the custom session
 */
export function clearCustomSession(): void {
  if (!isLocalStorageAvailable()) {
    return;
  }
  
  localStorage.removeItem(STORAGE_KEYS.CUSTOM_SESSION);
}

/**
 * Check if user has a valid custom session
 */
export function hasCustomSession(): boolean {
  try {
    if (!isLocalStorageAvailable()) {
      return false;
    }
    
    const data = localStorage.getItem(STORAGE_KEYS.CUSTOM_SESSION);
    if (!data) return false;
    
    const session: CustomSession = JSON.parse(data);
    
    // Check if expired
    return Date.now() < session.expires_at;
  } catch {
    return false;
  }
}
