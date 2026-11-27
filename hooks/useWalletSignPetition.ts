// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import useSWRMutation from "swr/mutation";
import { useSWRConfig } from "swr";


import { captureEvent, identifyUser } from "@/utils/analytics";
import { toast } from "@/components/ui/use-toast";
import { getUserInfo } from "@/utils/userStorage";
import { useAuthState } from "@/hooks/useAuthState";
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

interface UseWalletSignPetitionProps {
  petitionSlug: string;
  petitionTitle: string;
  isPublic?: boolean;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useWalletSignPetition({
  petitionSlug,
  petitionTitle,
  isPublic = true,
}: UseWalletSignPetitionProps) {
  const router = useRouter();
  const { userSignedIn, userInfo } = useAuthState();
  const [error, setError] = useState<string | null>(null);
  const [isPendingWalletConnect, setIsPendingWalletConnect] = useState(false);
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

  // Continue signing process after wallet connection
  useEffect(() => {
    if (isPendingWalletConnect && userSignedIn) {
      // User just connected their wallet, continue with signing
      proceedWithSigning();
    }
  }, [isPendingWalletConnect, userSignedIn]);

  const proceedWithSigning = async () => {
    setIsPendingWalletConnect(false);
    setError(null);

    try {
      // Get user info - this should be available after authentication
      const currentUserInfo = getUserInfo();
      
      if (!currentUserInfo?.id) {
        setError("User authentication required. Please try again.");
        return;
      }

      // Get referral code from URL
      const referralCode = getReferralCode();

      // Now sign the petition
      const signatureData = {
        amount: 0,
        is_public: isPublic,
        notify_event: true,
        signer_id: currentUserInfo.id,
        display_name: currentUserInfo.wallet_address || "Anonymous",
        ...(referralCode && { referral_code: referralCode }) // Include referral code if it exists
      };

      identifyUser(signatureData.signer_id,
        {
          petition: petitionTitle,
          name: signatureData.display_name,
          wallet_address: ""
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
          method: "wallet",
          referral_code: referralCode || null,
          referral_created: result.data?.referral_created || false,
        });

        toast({
          title: "Petition signed!",
          description: "Thank you for supporting this petition with your wallet.",
        });

        mutate(
          `/api/v2/petitions/${petitionSlug}/signatures/${currentUserInfo.id}`,
          { success: true, data: result.data },
          {
            revalidate: false,
          }
        );

        // Navigate to comment page
        router.replace(`/petitions/${petitionSlug}/comment`);
      } else {
        throw new Error(result.message || result.error || "Failed to sign petition. Please try again.");
      }
    } catch (error) {
      console.error("Error signing petition with wallet:", error);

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
    } finally {
    }
  };

  const handleWalletSign = async () => {
    setError(null);

    // If user is not signed in, proceed with signing will be triggered by useEffect
    if (!userSignedIn) {
      setIsPendingWalletConnect(true);
      return;
    }

    // If user is already connected, proceed directly
    await proceedWithSigning();
  };
  return {
    handleWalletSign,
    isSigning: isPendingWalletConnect || isCreatingSignature,
    error,
  };
} 
