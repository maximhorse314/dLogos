import { useState } from "react";
import { useToast } from "@/components/ui/use-toast";
import { loadFrontendAuth } from "@/services/frontendAuthLoader";

/**
 * Hook for managing Google sign-in
 */
export function useGoogle() {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);

  /**
   * Initiates Google OAuth sign-in.
   *
   * Returns whether the dispatch actually succeeded — a caller that persisted
   * state ahead of the (expected) redirect (the nominate flow's pending
   * record) needs to know when the redirect never happened at all, so it can
   * undo that write. This used to catch-and-toast with no way for a caller to
   * observe the failure; ADDITIVE (Promise<boolean> replaces Promise<void>,
   * so every existing fire-and-forget or try/catch caller is unaffected — see
   * the audit in AUTH_FIX_REPORT.md's round-3 section).
   */
  const signInWithGoogle = async (): Promise<boolean> => {
    try {
      setIsLoading(true);
      // Save current URL to redirect back after authentication
      const returnTo = window.location.pathname + window.location.search;
      localStorage.setItem("returnTo", returnTo);

      // Initiate Supabase OAuth with Google provider
      const supabase = (await loadFrontendAuth()).getClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/signin-with-google-callback`
        }
      });

      if (error) throw error;
      return true;
    } catch (error) {
      console.error("Error signing in with Google:", error);
      toast({
        title: "Error",
        description: "Failed to sign in with Google. Please try again.",
        variant: "destructive",
      });
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  return {
    signInWithGoogle,
    isLoading
  };
}

