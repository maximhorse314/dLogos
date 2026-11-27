// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import useSWRMutation from "swr/mutation";
import { useSWRConfig } from "swr";

import { captureEvent, identifyUser } from "@/utils/analytics";
import { toast } from "@/components/ui/use-toast";
import { getUserInfo } from "@/utils/userStorage";
import { formatDisplayName } from "@/utils/utils";
import useAuth from "@/hooks/useAuth";
import { useAuthState } from "@/hooks/useAuthState";

import { AUTH_ACTIONS } from "@/constants";
import { getFEAccessToken } from "@/utils/auth";

class ApiError extends Error {
  status: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status ?? 0;
  }
}

async function createSignature(url: string, { arg }: { arg: any }) {
  const { data, accessToken } = arg;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const response = await fetch(url, {
    method: "POST",
    headers: {
      ...headers,
      "Authorization": `Bearer ${accessToken}`
    },
    body: JSON.stringify(data),
  });

  const responseData = await response.json();

  if (!response.ok) {
    throw new ApiError(responseData.message || responseData.error || "Request failed", response.status);
  }

  return responseData;
}

interface UseSignPetitionProps {
  petitionSlug: string;
  petitionTitle: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  isPublic?: boolean;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useSignPetition({
  petitionSlug,
  petitionTitle,
  firstName = "",
  lastName = "",
  email = "",
  isPublic = true,
}: UseSignPetitionProps) {
  const router = useRouter();
  const { userSignedIn } = useAuthState();
  const { authenticate, isAuthenticating } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const { mutate } = useSWRConfig();
  const { trigger: triggerCreateSignature, isMutating: isCreatingSignature } = useSWRMutation(
    `/api/v2/petitions/${petitionSlug}/signatures`,
    createSignature,
  );

  // Extract referral code from URL
  const getReferralCode = () => {
    if (typeof window === "undefined") return null;
    
    const searchParams = new URLSearchParams(window.location.search);
    const refCode = searchParams.get("ref");
    
    return refCode || null;
  };

  const handleSign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      // If user isn't signed in, authenticate first
      if (!userSignedIn) {
        // Check if required fields are provided
        if (!firstName || !lastName || !email) {
          setError("First name, last name, and email are required when not logged in");
          return;
        }

        const profile = await authenticate({
          action: AUTH_ACTIONS.SHALLOW_LOGIN_EMAIL,
          first_name: firstName,
          last_name: lastName,
          email,
        });

        if (!profile) {
          throw new Error("Authentication failed");
        }
      }

      // Get referral code from URL
      const referralCode = getReferralCode();

      const signatureData = {
        amount: 0,
        is_public: isPublic,
        notify_event: true,
        signer_id: getUserInfo()?.id || "",
        display_name: userSignedIn
          ? formatDisplayName(getUserInfo()?.first_name, getUserInfo()?.last_name)
          : formatDisplayName(firstName, lastName),
        ...(referralCode && { referral_code: referralCode }) // Include referral code if it exists
      };

      identifyUser(signatureData.signer_id, 
        {
          petition: petitionTitle, 
          name: `${firstName} ${lastName}`, 
          email
        }
      );

      const accessToken = await getFEAccessToken();

      const result = await triggerCreateSignature({
        data: signatureData,
        accessToken,
      });

      if (result.success) {
        captureEvent("petition_v1:petition_sign", {
          petition_slug: petitionSlug,
          petition_title: petitionTitle,
          amount: 0,
          referral_code: referralCode || null,
          referral_created: result.data?.referral_created || false,
        });

        toast({
          title: "Petition signed!",
          description: "Thank you for supporting this petition.",
        });

        mutate(
          `/api/v2/petitions/${petitionSlug}/signatures/${getUserInfo()?.id}`,
          { success: true, data: result.data },
          {
            revalidate: false,
          }
        );
        // mutate(`/api/v2/petitions/${petitionSlug}/signatures/${getUserInfo()?.id}`);
        // mutate(`/api/v2/petitions/${petitionSlug}`);
        // mutate("/api/v2/petitions");
      } else {
        throw new Error(result.message || result.error || "Failed to sign petition. Please try again.");
      }
    } catch (error) {
      console.error("Error signing petition:", error);

      // Check for status code - default to 0 if not available
      const status = error instanceof ApiError
        ? error.status
        : (error as any)?.status ?? 0;

      // Handle specific status codes
      if (status === 409) {
        toast({
          title: "Alert",
          description: "You have already signed this petition!",
          variant: "confirmed",
        });
      } else {
        setError((error as Error).message || "Failed to sign petition. Please try again.");
        toast({
          variant: "destructive",
          title: "Error",
          description: (error as Error).message || "Failed to sign petition. Please try again.",
        });
      }
    }
  };

  return {
    handleSign,
    isSigning: isCreatingSignature || isAuthenticating,
    error
  };
} 
