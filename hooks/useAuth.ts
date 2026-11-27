import { useState } from "react";
import { saveUserInfo, clearCustomSession, createCustomSession, getDynamicUserId } from "@/utils/userStorage";
import { loadFrontendAuth } from "@/services/frontendAuthLoader";
import { getAvatarImageUrl } from "@/utils/utils";
import { AUTH_ACTIONS } from "@/constants";
import { rememberSignInMethod } from "@/utils/auth/lastSignInMethod";
import { claimWithX, signInWithEmailCode, signInWithEmailOnly, signInWithX } from "@/app/_shared/auth/actions";

interface AuthData {
  action?: string;
  id?: string;
  email?: string;
  supabase_user_id?: string;
  x_handle?: string;
  first_name?: string;
  last_name?: string;
  image_url?: string;
}

/**
 * One sign-in, by its flow's Server Action (`app/_shared/auth/actions.ts`). The verified flows send
 * the Supabase access token the browser holds after Supabase Auth; the email-only flow needs none.
 * Answers the profile, or `{ code_sent }` for an email-only sign-in on an existing account.
 */
async function authenticateUser(arg: AuthData): Promise<{ success: true; data: any; message?: string }> {
  const names = { first_name: arg.first_name || undefined, last_name: arg.last_name || undefined, image_url: arg.image_url || undefined };
  const token = async () => (await (await loadFrontendAuth()).getSession()).data.session?.access_token ?? "";
  let result;
  switch (arg.action) {
    case AUTH_ACTIONS.DEEP_LOGIN_EMAIL:
    case AUTH_ACTIONS.DEEP_LOGIN_GOOGLE:
      result = await signInWithEmailCode(await token(), { ...names, provider: arg.action === AUTH_ACTIONS.DEEP_LOGIN_GOOGLE ? "google" : "email" });
      break;
    case AUTH_ACTIONS.DEEP_LOGIN_X:
      result = await signInWithX(await token(), { ...names, email: arg.email ?? "" });
      break;
    case AUTH_ACTIONS.SHALLOW_TO_DEEP_X:
      result = await claimWithX(await token(), { ...names, profile_id: arg.id });
      break;
    default:
      result = await signInWithEmailOnly({ ...names, email: arg.email });
  }
  if (!result.success) throw new Error(result.message || "Authentication failed");
  const data = result.data as { profile?: Record<string, unknown>; had_x_handle?: boolean; code_sent?: true; email?: string };
  return { success: true, data: data.profile ? { ...data.profile, had_x_handle: data.had_x_handle } : data, message: result.message };
}

/**
 * Hook for handling authentication with the API
 * Returns functions to authenticate users and manage profile data
 */
const useAuth = () => {
  const [error, setError] = useState<string | null>(null);

  const [isMutating, setIsMutating] = useState(false);

  const trigger = async (arg: AuthData) => {
    setIsMutating(true);
    try {
      return await authenticateUser(arg);
    } finally {
      setIsMutating(false);
    }
  };

  /**
   * Authenticates a user with the API
   * If supabase_user_id is provided, it will link the profile to Supabase
   */
  const authenticate = async (userData: Partial<AuthData>) => {
    if (!userData.email) {
      setError("Email is required");
      return null;
    }

    setError(null);

    try {
      const authData = {
        action: AUTH_ACTIONS.SHALLOW_LOGIN_EMAIL,
        ...userData,
      };

      const result = await trigger(authData as AuthData);

      // An email-only sign-in on an existing account signs no one in: the server sent the email
      // code instead (services/auth). Callers with a code step use `shallowLoginEmail`.
      if (result.success && result.data?.code_sent) {
        setError(result.message ?? "This email has an account. Sign in with the code we sent you.");
        return null;
      }

      if (result.success && result.data) {
        saveUserInfo({
          id: result.data.id,
          dynamic_user_id: result.data.dynamic_user_id,
          email: result.data.email,
          x_handle: result.data.x_handle,
          supabase_user_id: result.data.supabase_user_id,
          first_name: result.data.first_name,
          last_name: result.data.last_name,
          username: result.data.username,
          image_url: getAvatarImageUrl(result.data.image_url) ?? undefined,
          created_at: new Date(result.data.created_at).getTime(),
          wallet_address: result.data.wallet_address,
        });

        // The one place that knows a sign-in SUCCEEDED and which method did
        // it, so the sign-in sheet can point a returning visitor back at it.
        rememberSignInMethod(authData.action);

        const dynamicUserId = getDynamicUserId();
        clearCustomSession();
        await createCustomSession(result.data.email, dynamicUserId || "");

        return result.data;
      }
      return null;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Authentication failed";
      setError(errorMessage);
      console.error("Authentication error:", err);
      return null;
    }
  };

  return {
    authenticate,
    isAuthenticating: isMutating,
    error,
  };
};

export default useAuth;
