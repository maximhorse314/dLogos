import { useState } from "react";
import { useToast } from "@/components/ui/use-toast";
import { loadFrontendAuth } from "@/services/frontendAuthLoader";

/**
 * Hook for managing X connection
 */
export function useTwitter() {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(false);

  /**
   * Initiates X OAuth connection.
   *
   * Returns whether the dispatch actually succeeded — see useGoogle.ts's
   * signInWithGoogle for why (a caller that persisted state ahead of the
   * expected redirect needs to know when that redirect never happened).
   * ADDITIVE: Promise<boolean> replaces Promise<void>, so every existing
   * fire-and-forget or try/catch caller is unaffected.
   */
  const linkTwitter = async (
    params?: {
      redirectCallback?: string;
    }
  ): Promise<boolean> => {
    const {
      redirectCallback = "link-x-callback"
    } = params || {};

    try {
      setIsLoading(true);
      // Save current URL to redirect back after authentication
      const returnTo = window.location.pathname + window.location.search;
      localStorage.setItem("returnTo", returnTo);


      // Initiate Supabase OAuth with X provider
      const supabase = (await loadFrontendAuth()).getClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "twitter",
        options: {
          redirectTo: `${window.location.origin}/auth/${redirectCallback}`
        }
      });

      if (error) throw error;
      return true;
    } catch (error) {
      console.error("Error connecting to X:", error);
      toast({
        title: "Error",
        description: "Failed to connect to X. Please try again.",
        variant: "destructive",
      });
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  return {
    linkTwitter,
    isLoading
  };
} 
