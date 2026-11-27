import { useEffect, useState } from "react";
import useAuth from "@/hooks/useAuth";
import { AUTH_ACTIONS } from "@/constants";
import { loadFrontendAuth, preloadFrontendAuth } from "@/services/frontendAuthLoader";
import { isUserNew } from "@/utils/auth";
import { requestEmailSignInCode } from "@/app/_shared/auth/actions";

interface UseOtpVerificationProps {
  email: string;
  onSuccess?: (result?: any) => void;
  /** The code was already sent (the email-only sign-in found an account): open on the code step. */
  codeSent?: boolean;
  userMetadata?: {
    first_name?: string;
    last_name?: string;
  };
}

export function useOtpVerification({ 
  email, 
  onSuccess, 
  codeSent = false,
  userMetadata,
}: UseOtpVerificationProps) {
  const { authenticate } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showOtpInput, setShowOtpInput] = useState(codeSent);

  // The auth client loads on use (services/frontendAuthLoader.ts). An email in the field means a
  // fan is about to enter a code: start the load now, so verifying does not wait for it.
  const hasEmail = email.length > 0;
  useEffect(() => {
    if (hasEmail) preloadFrontendAuth();
  }, [hasEmail]);

  const requestOtp = async () => {
    setError(null);
    setIsLoading(true);
    
    try {
      // Supabase mints the code; our server sends it (services/auth, docs/features/auth/architecture.md).
      const sent = await requestEmailSignInCode({ email, first_name: userMetadata?.first_name, last_name: userMetadata?.last_name });
      if (!sent.success) throw new Error(sent.message || "Couldn't send the code. Please try again.");

      setShowOtpInput(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  };
  
  const verifyOtp = async (otpValue: string) => {
    if (isLoading || !otpValue || otpValue.length !== 6) return;
    
    setError(null);
    setIsLoading(true);
    
    try {
      const supabase = (await loadFrontendAuth()).getClient();
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token: otpValue,
        type: "email"
      });

      if (error) throw error;

      if (data?.user) {
        const profile = await authenticate({
          action: AUTH_ACTIONS.DEEP_LOGIN_EMAIL,
          email,
          supabase_user_id: data.user.id,
          first_name: data.user.user_metadata?.first_name,
          last_name: data.user.user_metadata?.last_name,
        });

        if (!profile) {
          throw new Error("Authentication failed");
        }
        
        const isNewUser = isUserNew(data.user);
        
        const result = {
          isNewUser,
          userId: data.user.id,
          profile
        };
        
        if (onSuccess) {
          onSuccess(result);
        }
        
        return result;
      }
    } catch (err) {
      setError((err as Error).message);
      return { error: (err as Error).message };
    } finally {
      setIsLoading(false);
    }
  };
  
  const resetOtpState = () => {
    setShowOtpInput(false);
    setError(null);
  };
  
  return {
    isLoading,
    error,
    showOtpInput,
    requestOtp,
    verifyOtp,
    resetOtpState,
    setError
  };
} 
