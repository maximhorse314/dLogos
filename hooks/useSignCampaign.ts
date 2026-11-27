// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useState } from "react";
import useSWRMutation from "swr/mutation";
import { useSWRConfig } from "swr";
import { captureEvent } from "@/utils/analytics";
import useAuth from "@/hooks/useAuth";
import { useAuthState } from "@/hooks/useAuthState";
import { getAnonymousId, clearAnonymousId } from "@/utils/anonymousId";
import type {
  CreateCampaignSignatureRequest,
  CreateCampaignSignatureResponse,
} from "@/interfaces/campaign";

class ApiError extends Error {
  status: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status ?? 0;
  }
}

async function createSignature(
  url: string,
  { arg }: { arg: CreateCampaignSignatureRequest }
) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(arg),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new ApiError(data.message || data.error || "Request failed", response.status);
  }

  return data;
}

interface UseSignCampaignProps {
  campaignSlug: string;
  campaignTitle: string;
}

interface UseSignCampaignReturn {
  signCampaign: (data: CreateCampaignSignatureRequest) => Promise<CreateCampaignSignatureResponse | null>;
  isSigning: boolean;
  error: string | null;
  clearError: () => void;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useSignCampaign({
  campaignSlug,
  campaignTitle,
}: UseSignCampaignProps): UseSignCampaignReturn {
  const [error, setError] = useState<string | null>(null);
  const { mutate } = useSWRConfig();
  const { userSignedIn } = useAuthState();
  const { authenticate, isAuthenticating } = useAuth();

  const { trigger: triggerCreateSignature, isMutating } =
    useSWRMutation(
      `/api/v2/campaigns/${campaignSlug}/signatures`,
      createSignature
    );

  // Extract referral code from URL
  const getReferralCode = (): string | undefined => {
    if (typeof window === "undefined") return undefined;
    const searchParams = new URLSearchParams(window.location.search);
    return searchParams.get("ref") || undefined;
  };

  const signCampaign = async (
    data: CreateCampaignSignatureRequest
  ): Promise<CreateCampaignSignatureResponse | null> => {
    setError(null);

    try {
      // Include referral code if present in URL
      const referrerCode = data.referrer_code || getReferralCode();

      const result = await triggerCreateSignature({
        ...data,
        referrer_code: referrerCode,
      });

      if (result.success) {
        const signatureData = result.data as CreateCampaignSignatureResponse & {
          already_signed?: boolean;
        };

        // Track analytics
        captureEvent("campaign_v1:signature_created", {
          campaign_slug: campaignSlug,
          campaign_title: campaignTitle,
          is_public: data.is_public,
          has_comment: !!data.comment,
          referrer_code: referrerCode || null,
          already_signed: signatureData.already_signed || false,
        });

        // Invalidate campaign data cache to update counts
        mutate(`/api/v2/campaigns/${campaignSlug}`);
        mutate(`/api/v2/campaigns/${campaignSlug}/signatures`);

        // Link any anonymous nominations/votes to this signature
        const anonymousId = getAnonymousId();
        if (anonymousId) {
          try {
            await fetch(`/api/v2/campaigns/${campaignSlug}/link-anonymous`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                anonymous_id: anonymousId,
                signature_id: signatureData.id,
              }),
            });
            // Clear the anonymous ID after linking
            clearAnonymousId();
          } catch (linkError) {
            // Linking failure shouldn't block signature success
            console.warn("Failed to link anonymous nominations:", linkError);
          }
        }

        // Auto-authenticate user after signing (if not already signed in)
        // IMPORTANT: We defer authentication to prevent auth state changes from
        // triggering the AppShell layout switch mid-flow. The thank you overlay
        // runs for 2000ms, so we wait 2500ms to ensure the modal flow can proceed.
        const shouldAuthenticate = !userSignedIn;

        if (shouldAuthenticate) {
          // Defer auth until after thank you overlay (2000ms) + buffer
          setTimeout(async () => {
            try {
              const profile = await authenticate({
                email: data.email,
                first_name: data.first_name,
                last_name: data.last_name,
              });

              if (profile) {
                // Set flag to skip onboarding for campaign signers
                localStorage.setItem("campaignSignerSkipOnboarding", "true");

                // Link signature to profile (fire and forget)
                fetch(
                  `/api/v2/campaigns/${campaignSlug}/signatures/${signatureData.id}/link-profile`,
                  {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ profile_id: profile.id }),
                  }
                ).catch((err) => {
                  console.warn("Failed to link signature to profile:", err);
                });

                // Track auto-auth event
                captureEvent("campaign_v1:auto_authenticated", {
                  campaign_slug: campaignSlug,
                  profile_id: profile.id,
                  already_signed: signatureData.already_signed || false,
                });
              }
            } catch (authError) {
              // Auth failure shouldn't block signature success
              console.warn("Deferred auto-authentication failed:", authError);
            }
          }, 2500); // Wait for thank you overlay (2000ms) + buffer before auth
        }

        return signatureData;
      }

      throw new Error(result.message || result.error || "Failed to sign campaign");
    } catch (err) {
      const errorMessage =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
          ? err.message
          : "An unexpected error occurred";

      setError(errorMessage);
      console.error("Sign campaign error:", err);
      return null;
    }
  };

  const clearError = () => setError(null);

  return {
    signCampaign,
    isSigning: isMutating || isAuthenticating,
    error,
    clearError,
  };
}
