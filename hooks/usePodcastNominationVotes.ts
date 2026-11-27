// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import useSWRMutation from "swr/mutation";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";

import { getFEAccessToken } from "@/utils/auth";
import { useSWRConfig } from "swr";
import { SWR_KEYS } from "@/utils/swrKeys";
import { useMemo, useRef, useEffect } from "react";
import { captureEvent } from "@/utils/analytics";
import { PodcastNomination, PodcastNominationVote } from "@/interfaces/podcast";

// SWR fetcher function for signature status
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    // For 404 errors, this means no signatures exist
    if (response.status === 404) {
      return { success: true, data: { signatures: [], votes: [] } };
    }
    throw new Error("Failed to fetch");
  }
  const result = await response.json();
  // Transform signatures to votes for backwards compatibility
  const signatures = result?.data?.signatures || [];
  return {
    ...result,
    data: {
      ...result.data,
      signatures,
      // Map signatures to votes array for backwards compatibility
      votes: signatures.map((sig: any) => ({
        id: sig.id,
        podcast_id: sig.podcast_id,
        x_handle: sig.x_handle,
        voter_id: sig.signer_id,
        comment: sig.comment,
        field: sig.field,
        has_warm_connection: sig.has_warm_connection,
        warm_connection_details: sig.warm_connection_details,
        created_at: sig.created_at,
        voter: sig.signer,
      })),
    },
  };
};

// SWR mutation for signature create/update
// Note: Uses signatures API endpoints
const signatureAction = async (
  url: string,
  { arg }: {
    arg: {
      method: "POST" | "PUT" | "DELETE",
      accessToken: string,
      x_handle: string,
      comment?: string,
      email?: string,
      first_name?: string,
      last_name?: string,
      signatureId?: string,
    }
  }
) => {
  const { accessToken, method, comment, x_handle, email, first_name, last_name, signatureId } = arg;

  // Build the URL based on method
  // POST: /api/v2/podcasts/{id}/nominations/{xHandle}/signatures
  // PUT (comment): /api/v2/podcasts/{id}/nominations/{xHandle}/signatures/{signatureId}/comment
  // DELETE: /api/v2/podcasts/{id}/nominations/{xHandle}/signatures/{signatureId}
  let requestUrl = url;
  if (method === "PUT" && signatureId) {
    requestUrl = `${url}/${signatureId}/comment`;
  } else if (method === "DELETE" && signatureId) {
    requestUrl = `${url}/${signatureId}`;
  }

  const body: any = {};
  if (method === "POST") {
    // For POST, include all required signature fields
    if (email) body.email = email;
    if (first_name) body.first_name = first_name;
    if (last_name) body.last_name = last_name;
    if (comment) body.comment = comment;
  } else if (method === "PUT") {
    body.comment = comment || "";
  }

  const response = await fetch(requestUrl, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken && { "Authorization": `Bearer ${accessToken}` })
    },
    ...(method !== "DELETE" && { body: JSON.stringify(body) })
  });

  if (!response.ok) {
    // Handle 204 No Content for DELETE
    if (response.status === 204) {
      return { success: true };
    }
    const errorData = await response.json();
    throw new Error(errorData.message || errorData.error || "Failed to update signature");
  }

  // Handle empty response for 204
  if (response.status === 204) {
    return { success: true };
  }

  const result = await response.json();
  // Map signature response to vote format for backwards compatibility
  if (result?.data?.signature) {
    result.data.vote = {
      id: result.data.signature.id,
      podcast_id: result.data.signature.podcast_id,
      x_handle: result.data.signature.x_handle,
      voter_id: result.data.signature.signer_id,
      comment: result.data.signature.comment,
      created_at: result.data.signature.created_at,
    };
  }
  return result;
};

interface UsePodcastNominationVotesOptions {
  podcastId?: string;
  xHandle?: string;
  voterId?: string;
  checkVoter?: boolean;
  readEnabled?: boolean;
  page?: number;
  limit?: number;
  includePodcast?: boolean;
  includeNominee?: boolean;
  includeVoter?: boolean;
  fallbackVotes?: PodcastNominationVote[];
  onVoteSuccess?: (vote?: PodcastNominationVote) => void;
  onUnvoteSuccess?: () => void;
  onVoteChange?: (isVoted: boolean, vote?: PodcastNominationVote) => void;
}

/**
 * Enhanced custom hook to handle podcast nomination votes
 * @param options - Configuration object with all optional parameters
 * @param options.podcastId - Filter by podcast UUID
 * @param options.xHandle - Filter by nominee's X handle
 * @param options.voterId - Filter by voter's profile UUID
 * @param options.checkVoter - Whether to filter by current user's voter ID
 * @param options.page - Page number for pagination
 * @param options.limit - Items per page
 * @param options.includePodcast - Include podcast details in response
 * @param options.includeNominee - Include nominee details in response
 * @param options.includeVoter - Include voter details in response
 * @param options.fallbackVotes - Initial votes data (e.g., from SSR) to use while fetching
 * @param options.onVoteSuccess - Callback after successful vote creation (receives vote data)
 * @param options.onUnvoteSuccess - Callback after successful vote removal
 * @param options.onVoteChange - Callback after any vote state change (receives isVoted and optional vote data)
 * @returns Object with voting state and functions to toggle votes
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const usePodcastNominationVotes = (
  options: UsePodcastNominationVotesOptions = {}
) => {
  const {
    podcastId,
    xHandle,
    voterId,
    checkVoter,
    readEnabled = true,
    page,
    limit,
    includePodcast,
    includeNominee,
    includeVoter,
    fallbackVotes,
    onVoteSuccess,
    onUnvoteSuccess,
    onVoteChange,
  } = options;
  const { mutate, cache } = useSWRConfig();
  const { userSignedIn, userInfo } = useAuthState();

  // Memoize the SWR key - build query string for signatures endpoint
  const votesKey = useMemo(() => {
    if (!readEnabled) return null;

    // New signatures API requires podcastId and xHandle in URL path
    if (!podcastId || !xHandle) return null;

    // When checking voter status, wait for user email to resolve before fetching
    // to avoid a double-fetch (first without email, then with email)
    if (checkVoter && userSignedIn && !userInfo?.email) return null;

    const normalizedHandle = xHandle.toLowerCase().replace(/^@/, "");
    const params = new URLSearchParams();

    // Filter by user's email if checking voter status
    if (checkVoter && userInfo?.email) {
      params.append("email", userInfo.email);
    }

    // Add pagination options
    if (page) params.append("page", page.toString());
    if (limit) params.append("limit", limit.toString());

    const queryString = params.toString();
    return `/api/v2/podcasts/${podcastId}/nominations/${normalizedHandle}/signatures${queryString ? `?${queryString}` : ""}`;
  }, [
    podcastId,
    xHandle,
    checkVoter,
    readEnabled,
    userInfo?.email,
    page,
    limit,
  ]);

  const { data: votesData, error, mutate: mutateVotes } = useSWR(
    votesKey,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 45000, // 45 seconds - vote status changes with user actions
      focusThrottleInterval: 90000, // 1.5 minutes
      errorRetryCount: 2,
      errorRetryInterval: 2000,
      keepPreviousData: true, // Preserve vote state during key changes (e.g., when userInfo loads)
      fallbackData: fallbackVotes 
        ? { success: true, data: { votes: fallbackVotes } } 
        : undefined, // Don't use empty fallback - rely on keepPreviousData instead
      onError: (error) => {
        // Only log unexpected errors, not 404s
        if (!error.message.includes("404")) {
          console.error("Unexpected error fetching vote status:", error);
        }
      }
    }
  );

  // Mutation URL for signatures API
  const normalizedXHandle = xHandle?.toLowerCase().replace(/^@/, "");
  const mutationUrl = podcastId && xHandle
    ? `/api/v2/podcasts/${podcastId}/nominations/${normalizedXHandle}/signatures`
    : null;

  const { trigger: mutateVote, isMutating } = useSWRMutation(
    mutationUrl,
    signatureAction
  );

  // Ref to track the confirmed voted state - prevents flickering during transitions
  const confirmedVotedRef = useRef<boolean>(false);
  // Track if user explicitly unvoted (to allow hasVoted to become false)
  const didUnvoteRef = useRef<boolean>(false);

  // Compute the current vote/signature status from data
  const computedHasVoted = useMemo((): boolean => {
    // Both podcast_id and x_handle must be present to check vote status
    if (!podcastId || !xHandle) return false;
    if (!readEnabled) return false;

    if (!votesData?.success || !checkVoter) return false;

    // When using signatures API with email filter, any signature returned means user has signed
    const signatures = votesData?.data?.signatures;
    if (signatures && signatures.length > 0) return true;

    // Fallback: check votes array for backwards compatibility
    const votes = votesData?.data?.votes as PodcastNominationVote[] | undefined;
    const voterIdToUse = voterId || userInfo?.id;
    return !!(votes && votes.length > 0 && voterIdToUse && votes.some((vote: PodcastNominationVote) => vote.voter_id === voterIdToUse));
  }, [votesData, userInfo?.id, podcastId, xHandle, checkVoter, voterId, readEnabled]);

  // Update the confirmed state when computed value becomes true
  // This "latches" the voted state to prevent flickering during auth/SWR transitions
  useEffect(() => {
    if (computedHasVoted) {
      confirmedVotedRef.current = true;
      didUnvoteRef.current = false; // Reset unvote flag when we confirm a vote
    } else if (didUnvoteRef.current) {
      // Only reset confirmedVotedRef if user explicitly unvoted
      confirmedVotedRef.current = false;
    }
  }, [computedHasVoted]);

  // Return the stable hasVoted state - latched to prevent UI flicker
  // Will only become false if: (1) computed is false AND (2) user never voted OR explicitly unvoted
  const hasVoted = computedHasVoted || (confirmedVotedRef.current && !didUnvoteRef.current);

  const isLoading = useMemo(() => {
    // Show loading if we have no data and we're not mutating
    if (!votesData && !isMutating) return true;
    
    // Show loading if we're mutating
    return isMutating;
  }, [votesData, isMutating]); 

  /**
   * Create a new vote on a nomination
   * @param comment - Optional comment for the vote
   */
  const createVote = async (comment?: string) => {
    if (!podcastId) {
      toast({
        title: "Error",
        description: "Podcast ID is required to create a vote.",
        variant: "destructive"
      });
      return false;
    }

    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Authentication required",
        description: "Please log in to vote for nominations.",
        variant: "destructive"
      });
      return false;
    }

    if (!xHandle) {
      toast({
        title: "Error",
        description: "Cannot vote against an empty X Handle.",
        variant: "destructive"
      });
      return false;
    }

    try {
      // Make API call to create signature
      const accessToken = await getFEAccessToken();
      const response = await mutateVote({
        method: "POST",
        accessToken,
        x_handle: xHandle,
        comment,
        // Pass user details for signature creation
        email: userInfo.email || "",
        first_name: userInfo.first_name || userInfo.email?.split("@")[0] || "Anonymous",
        last_name: userInfo.last_name || "",
      });

      // Extract the vote data from response
      const newVote: PodcastNominationVote | undefined = response?.data?.vote;

      // Capture PostHog event for successful vote creation
      captureEvent("podcast_v1:nomination_vote_create", {
        podcast_id: podcastId,
        nominee_x_handle: xHandle,
        user_id: userInfo.id,
        user_email: userInfo.email,
        source: "usePodcastNominationVotes",
        comment: comment || undefined,
        timestamp: new Date().toISOString()
      });

      // Show success toast
      toast({
        title: "Vote recorded!",
        description: "Thanks for voting for this nomination."
      });

      // Revalidate cache to reflect new vote
      mutateVotes();

      // Call success callbacks
      if (onVoteChange) {
        onVoteChange(true, newVote);
      }
      if (onVoteSuccess) {
        onVoteSuccess(newVote);
      }

      return true;

    } catch (error) {
      console.error("Error creating vote:", error);
      
      const errorMessage = (error as Error).message;
      
      // Check if it's a 409 conflict (already voted)
      if (errorMessage.includes("already voted") || errorMessage.includes("409")) {
        toast({
          title: "Already voted",
          description: "You have already voted for this nomination.",
          variant: "default"
        });
        
        // Call success callbacks since the vote exists (no vote data available for 409)
        if (onVoteChange) {
          onVoteChange(true, undefined);
        }
        if (onVoteSuccess) {
          onVoteSuccess();
        }
        
        return true; // Consider it a success since the vote exists
      }
      
      // Show specific error messages for different error types
      if (errorMessage.includes("Unauthorized") || errorMessage.includes("Authentication") || errorMessage.includes("401")) {
        toast({
          title: "Authentication required",
          description: "Your session has expired. Please log in again to vote.",
          variant: "destructive"
        });
      } else if (errorMessage.includes("not found") || errorMessage.includes("404")) {
        toast({
          title: "Nomination not found",
          description: "The podcast or nomination could not be found.",
          variant: "destructive"
        });
      } else {
        // Generic error message for all other cases
        toast({
          title: "Failed to submit vote",
          description: error instanceof Error ? error.message : "An unexpected error occurred. Please try again.",
          variant: "destructive"
        });
      }
      
      // Track error event
      captureEvent("podcast_v1:nomination_vote_create_fail", {
        podcast_id: podcastId,
        nominee_x_handle: xHandle,
        user_id: userInfo.id,
        user_email: userInfo.email,
        error: error instanceof Error ? error.message : "Unknown error",
        source: "usePodcastNominationVotes",
        timestamp: new Date().toISOString()
      });

      return false;
    }
  };

  /**
   * Update the comment on an existing vote
   * @param comment - Updated comment text
   */
  const updateVote = async (comment?: string) => {
    if (!podcastId) {
      toast({
        title: "Error",
        description: "Podcast ID is required to update vote.",
        variant: "destructive"
      });
      return false;
    }

    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Authentication required",
        description: "Please log in to update your vote.",
        variant: "destructive"
      });
      return false;
    }

    if (!xHandle) {
      toast({
        title: "Error",
        description: "Cannot update vote for an empty X Handle.",
        variant: "destructive"
      });
      return false;
    }

    try {
      // Get the user's signature ID for update
      const signatures = votesData?.data?.signatures || [];
      const userSignature = signatures[0]; // First signature is the user's (filtered by email)
      if (!userSignature?.id) {
        toast({
          title: "Error",
          description: "Could not find your signature to update.",
          variant: "destructive"
        });
        return false;
      }

      // Make API call to update signature comment
      const accessToken = await getFEAccessToken();
      const response = await mutateVote({
        method: "PUT",
        accessToken,
        x_handle: xHandle,
        comment,
        signatureId: userSignature.id,
      });

      // Extract the vote data from response
      const updatedVoteData: PodcastNominationVote | undefined = response?.data?.vote;

      // Capture PostHog event for successful vote update
      captureEvent("podcast_v1:nomination_vote_update", {
        podcast_id: podcastId,
        nominee_x_handle: xHandle,
        user_id: userInfo.id,
        user_email: userInfo.email,
        source: "usePodcastNominationVotes",
        comment: comment || undefined,
        timestamp: new Date().toISOString()
      });

      // Show success toast
      toast({
        title: "Vote updated!",
        description: "Your vote comment has been updated."
      });

      // Revalidate cache to reflect updated vote
      mutateVotes();

      // Call success callbacks with the updated vote data
      if (onVoteChange) {
        onVoteChange(true, updatedVoteData);
      }
      if (onVoteSuccess) {
        onVoteSuccess(updatedVoteData);
      }

      return true;

    } catch (error) {
      console.error("Error updating vote:", error);
      
      const errorMessage = (error as Error).message;
      
      // Show specific error messages for different error types
      if (errorMessage.includes("Unauthorized") || errorMessage.includes("Authentication") || errorMessage.includes("401")) {
        toast({
          title: "Authentication required",
          description: "Your session has expired. Please log in again.",
          variant: "destructive"
        });
      } else if (errorMessage.includes("not found") || errorMessage.includes("404")) {
        toast({
          title: "Vote not found",
          description: "Could not find your vote to update. It may have been deleted.",
          variant: "destructive"
        });
      } else {
        // Generic error message for all other cases
        toast({
          title: "Failed to update vote",
          description: error instanceof Error ? error.message : "An unexpected error occurred. Please try again.",
          variant: "destructive"
        });
      }
      
      // Track error event
      captureEvent("podcast_v1:nomination_vote_update_fail", {
        podcast_id: podcastId,
        nominee_x_handle: xHandle,
        user_id: userInfo.id,
        user_email: userInfo.email,
        error: error instanceof Error ? error.message : "Unknown error",
        source: "usePodcastNominationVotes",
        timestamp: new Date().toISOString()
      });

      return false;
    }
  };

  /**
   * Toggle vote on a nomination (add or remove vote)
   * @param comment - Optional comment when creating a new vote
   */
  const toggleVote = async (comment?: string) => {
    if (!podcastId) {
      toast({
        title: "Error",
        description: "Podcast ID is required to toggle vote.",
        variant: "destructive"
      });
      return false;
    }

    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Authentication required",
        description: "Please log in to vote for nominations.",
        variant: "destructive"
      });
      return false;
    }

    if (!xHandle) {
      toast({
        title: "Error",
        description: "Cannot vote against an empty X Handle.",
        variant: "destructive"
      });
      return false;
    }

    // Check if user has voted
    const wasVoted = hasVoted;

    try {
      // For DELETE, get the user's signature ID
      let signatureId: string | undefined;
      if (wasVoted) {
        const signatures = votesData?.data?.signatures || [];
        const userSignature = signatures[0];
        if (!userSignature?.id) {
          toast({
            title: "Error",
            description: "Could not find your signature to remove.",
            variant: "destructive"
          });
          return hasVoted;
        }
        signatureId = userSignature.id;
      }

      // Make API call
      const accessToken = await getFEAccessToken();
      const response = await mutateVote({
        method: wasVoted ? "DELETE" : "POST",
        accessToken,
        x_handle: xHandle,
        comment: wasVoted ? undefined : comment,
        signatureId: wasVoted ? signatureId : undefined,
        // Pass user details for signature creation
        email: !wasVoted ? (userInfo.email || "") : undefined,
        first_name: !wasVoted ? (userInfo.first_name || userInfo.email?.split("@")[0] || "Anonymous") : undefined,
        last_name: !wasVoted ? (userInfo.last_name || "") : undefined,
      });

      // Extract the vote data from response (only for POST, DELETE returns success: true)
      const newVote: PodcastNominationVote | undefined = !wasVoted ? response?.data?.vote : undefined;

      // Capture PostHog event for successful vote
      captureEvent("podcast_v1:nomination_vote_toggle", {
        podcast_id: podcastId,
        nominee_x_handle: xHandle,
        action: wasVoted ? "unvote" : "vote",
        user_id: userInfo.id,
        user_email: userInfo.email,
        previous_vote_state: wasVoted,
        new_vote_state: !wasVoted,
        source: "usePodcastNominationVotes",
        vote_count_change: wasVoted ? -1 : 1,
        is_confirmed_vote: true,
        comment: comment || undefined,
        timestamp: new Date().toISOString()
      });

      // Show success toast
      toast({
        title: wasVoted ? "Vote removed!" : "Vote recorded!",
        description: wasVoted
          ? "Your vote has been removed."
          : "Thanks for voting for this nomination."
      });

      // Revalidate cache to reflect vote change
      mutateVotes();

      // Call appropriate success callbacks based on action
      if (!wasVoted) {
        // Vote created
        if (onVoteChange) {
          onVoteChange(true, newVote);
        }
        if (onVoteSuccess) {
          onVoteSuccess(newVote);
        }
      } else {
        // Vote removed - set flag to allow hasVoted to become false
        didUnvoteRef.current = true;
        confirmedVotedRef.current = false;
        if (onVoteChange) {
          onVoteChange(false);
        }
        if (onUnvoteSuccess) {
          onUnvoteSuccess();
        }
      }

      return !wasVoted;

    } catch (error) {
      console.error("Error updating vote:", error);
      
      const errorMessage = (error as Error).message;
      
      // Check if it's a 409 conflict (already voted)
      if (errorMessage.includes("already voted") || errorMessage.includes("409")) {
        toast({
          title: "Already voted",
          description: "You have already voted for this nomination.",
          variant: "default"
        });
        
        // Call success callbacks only if this was a vote attempt (not unvote)
        // Since the vote already exists (409), treat it as a successful vote
        if (!wasVoted) {
          if (onVoteChange) {
            onVoteChange(true, undefined);
          }
          if (onVoteSuccess) {
            onVoteSuccess(undefined);
          }
        }
        
        // Don't revert optimistic updates - keep the voted state
        return true;
      }
      
      // Show specific error messages for different error types
      if (errorMessage.includes("Unauthorized") || errorMessage.includes("Authentication") || errorMessage.includes("401")) {
        toast({
          title: "Authentication required",
          description: "Your session has expired. Please log in again to vote.",
          variant: "destructive"
        });
      } else if (errorMessage.includes("not found") || errorMessage.includes("404")) {
        toast({
          title: wasVoted ? "Vote not found" : "Nomination not found",
          description: wasVoted 
            ? "Could not find your vote to remove. It may have already been deleted."
            : "The podcast or nomination could not be found.",
          variant: "destructive"
        });
      } else {
        // Generic error message for all other cases
        toast({
          title: wasVoted ? "Failed to remove vote" : "Failed to submit vote",
          description: error instanceof Error ? error.message : "An unexpected error occurred. Please try again.",
          variant: "destructive"
        });
      }
      
      // Track error event
      captureEvent("podcast_v1:nomination_vote_fail", {
        podcast_id: podcastId,
        nominee_x_handle: xHandle,
        action: wasVoted ? "unvote" : "vote",
        user_id: userInfo.id,
        user_email: userInfo.email,
        error: error instanceof Error ? error.message : "Unknown error",
        source: "usePodcastNominationVotes",
        timestamp: new Date().toISOString()
      });

      // Return current vote status after error
      return hasVoted;
    }
  };

  return {
    hasVoted,
    isLoading: isLoading || isMutating,
    votes: votesData?.data?.votes as PodcastNominationVote[] | undefined,
    signatures: votesData?.data?.signatures,
    mutate: mutateVotes,
    createVote,
    updateVote,
    toggleVote,
  };
}; 
