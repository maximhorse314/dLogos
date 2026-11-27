import React, { useState, useCallback, useEffect } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useAuthState } from "@/hooks/useAuthState";
import { formatDistanceToNow } from "date-fns";
import { useFeaturedSignatures } from "@/hooks/useFeaturedSignatures";
import { frontendAuthService } from "@/services/frontendAuthService";
import type { PetitionSignature } from "@/interfaces/petition";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { getAvatarImageUrl } from "@/utils/utils";
import { FanTooltip } from "@/components/FanTooltip";

interface FeaturedCommentsTableProps {
  petitionSlug: string;
  fallbackData?: PetitionSignature[];
}

export function FeaturedCommentsTable({
  petitionSlug,
  fallbackData
}: FeaturedCommentsTableProps) {
  const { userInfo, userSignedIn } = useAuthState();
  const { signatures, isLoading, isError } = useFeaturedSignatures(petitionSlug, fallbackData);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  // State for tracking liked signatures and their like counts
  const [likedSignatures, setLikedSignatures] = useState<Record<string, boolean>>({});
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [isLoadingLikes, setIsLoadingLikes] = useState(false);

  // State for tooltip hover management
  const [hoveredSignature, setHoveredSignature] = useState<string | null>(null);
  const [hoverTimeout, setHoverTimeout] = useState<NodeJS.Timeout | null>(null);
  const [isTooltipHovered, setIsTooltipHovered] = useState(false);
  const [isAvatarHovered, setIsAvatarHovered] = useState(false);

  // Initialize like counts to 0 for all signatures
  useEffect(() => {
    if (!signatures || signatures.length === 0) return;

    const initialCounts: Record<string, number> = {};
    signatures.forEach(signature => {
      initialCounts[signature.id] = 0;
    });

    setLikeCounts(initialCounts);
  }, [signatures]);

  // Memoize the fetch function to avoid recreation on each render
  const fetchSignatureLikes = useCallback(async (signatureId: string) => {
    try {
      let url = `/api/v2/signatures/${signatureId}/likes`;

      // Add profile_id parameter if user is signed in
      if (userSignedIn && userInfo) {
        url += `?profile_id=${userInfo.id}`;
      }

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      return data.success ? data.data : null;
    } catch (error) {
      console.error(`Error fetching likes for signature ${signatureId}:`, error);
      return null;
    }
  }, [userSignedIn, userInfo]);

  // Fetch initial like counts for all signatures
  useEffect(() => {
    if (!signatures || signatures.length === 0) return;

    let isMounted = true;
    setIsLoadingLikes(true);

    const fetchLikeCounts = async () => {
      try {
        const initialLikeCounts: Record<string, number> = {};
        const initialLikedState: Record<string, boolean> = {};

        // Process in batches to avoid too many simultaneous requests
        const batchSize = 20; // Increased batch size

        // Create an array of all signature IDs
        const signatureIds = signatures.map(signature => signature.id);

        // Process signatures in batches
        for (let i = 0; i < signatureIds.length; i += batchSize) {
          const batchIds = signatureIds.slice(i, i + batchSize);

          const results = await Promise.allSettled(
            batchIds.map(signatureId => fetchSignatureLikes(signatureId))
          );

          // Process results
          results.forEach((result, index) => {
            if (result.status === "fulfilled" && result.value) {
              const signatureId = batchIds[index];
              initialLikeCounts[signatureId] = result.value.total_likes || 0;

              if (userSignedIn && userInfo) {
                initialLikedState[signatureId] = result.value.has_liked || false;
              }
            }
          });

          // Add a small delay between batches to prevent overwhelming the server
          if (i + batchSize < signatureIds.length) {
            await new Promise(resolve => setTimeout(resolve, 100));
          }
        }

        // Only update state if component is still mounted
        if (isMounted) {
          setLikeCounts(prevCounts => ({
            ...prevCounts,
            ...initialLikeCounts
          }));
          setLikedSignatures(prevLiked => ({
            ...prevLiked,
            ...initialLikedState
          }));
        }
      } catch (error) {
        console.error("Error fetching like data:", error);
      } finally {
        if (isMounted) {
          setIsLoadingLikes(false);
        }
      }
    };

    fetchLikeCounts();

    // Cleanup function to prevent state updates if component unmounts
    return () => {
      isMounted = false;
    };
  }, [signatures, userInfo, userSignedIn, fetchSignatureLikes]);

  // Handle like button click
  const handleLike = async (signatureId: string) => {
    try {
      const isLiked = likedSignatures[signatureId];

      // Get the current session to use for authorization
      const { data: { session } } = await frontendAuthService.getSession();

      if (!session) {
        setShowAuthDialog(true);
        return;
      }

      const headers = {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session.access_token}`
      };

      // Optimistic update
      setLikedSignatures(prev => ({
        ...prev,
        [signatureId]: !isLiked
      }));

      setLikeCounts(prev => ({
        ...prev,
        [signatureId]: Math.max(0, (prev[signatureId] || 0) + (isLiked ? -1 : 1))
      }));

      if (isLiked) {
        // Unlike (delete the like)
        const response = await fetch(`/api/v2/signatures/${signatureId}/likes`, {
          method: "DELETE",
          headers,
        });

        const data = await response.json();

        // If the API call fails, revert the optimistic update
        if (!data.success) {
          setLikedSignatures(prev => ({
            ...prev,
            [signatureId]: true
          }));

          setLikeCounts(prev => ({
            ...prev,
            [signatureId]: (prev[signatureId] || 0) + 1
          }));

          console.error("Failed to unlike:", data.error);
        }
      } else {
        // Like (create a new like)
        const response = await fetch(`/api/v2/signatures/${signatureId}/likes`, {
          method: "POST",
          headers,
        });

        const data = await response.json();

        // If the API call fails, revert the optimistic update
        if (!data.success) {
          setLikedSignatures(prev => ({
            ...prev,
            [signatureId]: false
          }));

          setLikeCounts(prev => ({
            ...prev,
            [signatureId]: Math.max(0, (prev[signatureId] || 0) - 1)
          }));

          console.error("Failed to like:", data.error);
        }
      }
    } catch (error) {
      console.error("Error toggling like:", error);

      // Revert to previous state on error
      fetchSignatureLikes(signatureId).then(data => {
        if (data) {
          setLikedSignatures(prev => ({
            ...prev,
            [signatureId]: data.has_liked || false
          }));

          setLikeCounts(prev => ({
            ...prev,
            [signatureId]: data.total_likes || 0
          }));
        }
      });
    }
  };

  // Hover handler functions for tooltip
  const handleAvatarMouseEnter = (signatureId: string) => {
    if (hoverTimeout) {
      clearTimeout(hoverTimeout);
    }
    setIsAvatarHovered(true);
    setHoveredSignature(signatureId);
  };

  const handleAvatarMouseLeave = () => {
    setIsAvatarHovered(false);
    const timeout = setTimeout(() => {
      if (!isTooltipHovered) {
        setHoveredSignature(null);
      }
    }, 50);
    setHoverTimeout(timeout);
  };

  const handleTooltipMouseEnter = () => {
    if (hoverTimeout) {
      clearTimeout(hoverTimeout);
    }
    setIsTooltipHovered(true);
  };

  const handleTooltipMouseLeave = () => {
    setIsTooltipHovered(false);
    if (!isAvatarHovered) {
      setHoveredSignature(null);
    }
  };

  const featuredComments = signatures
    // Sort by created_at (newest first)
    .sort((a, b) => {
      if (!a.created_at || !b.created_at) return 0;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });



  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 bg-white dark:bg-gray-900/60 rounded-xl border border-gray-100 dark:border-gray-800 shadow-sm">
        <div className="animate-pulse flex flex-col items-center space-y-4 w-full">
          <div className="h-20 w-20 bg-gray-200 dark:bg-gray-800 rounded-full"></div>
          <div className="h-6 w-40 bg-gray-200 dark:bg-gray-800 rounded"></div>
          <div className="h-4 w-64 bg-gray-200 dark:bg-gray-800 rounded"></div>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 bg-white dark:bg-gray-900/60 rounded-xl border border-gray-100 dark:border-gray-800 shadow-sm">
        <div className="flex items-center justify-center w-20 h-20 bg-red-50 dark:bg-red-900/20 rounded-full mb-6">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-red-500 dark:text-red-400"
          >
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
        </div>
        <h3 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-3">Failed to load featured comments</h3>
        <p className="text-gray-500 dark:text-gray-400 max-w-md mx-auto text-center">
          There was an error loading featured comments. Please try again later.
        </p>
      </div>
    );
  }

  if (featuredComments.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 bg-white dark:bg-gray-900/60 rounded-xl border border-gray-100 dark:border-gray-800 shadow-sm">
        <div className="flex items-center justify-center w-20 h-20 bg-purple-50 dark:bg-purple-900/20 rounded-full mb-6">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-purple-500 dark:text-purple-400"
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
          </svg>
        </div>
        <h3 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-3">No featured comments yet</h3>
        <p className="text-gray-500 dark:text-gray-400 max-w-md mx-auto text-center">
          Be the first to leave a meaningful comment on this petition.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pr-1.5 pb-2">
      {featuredComments.map((signature) => {
        const isCurrentUser = userInfo?.id === signature.signer_id;
        const isLiked = likedSignatures[signature.id] || false;

        return (
          <div
            key={signature.id}
            id={`supporter-${signature.id}`}
            className="bg-white dark:bg-gray-900 rounded-xl shadow-sm hover:shadow-md border border-gray-100 dark:border-gray-800 overflow-hidden transition-all duration-300"
          >
            <div className="p-6">
              {/* User info section - moved to the top */}
              <div className="flex items-center space-x-3 mb-4">
                <div
                  className="relative cursor-pointer"
                  onMouseEnter={() => handleAvatarMouseEnter(signature.id)}
                  onMouseLeave={handleAvatarMouseLeave}
                >
                  <Avatar className="h-10 w-10 border-2 border-white dark:border-gray-800 shadow-sm transition-transform hover:scale-110">
                    {signature.signer?.image_url ? (
                      <AvatarImage
                        src={getAvatarImageUrl(signature.signer?.image_url) ?? undefined}
                        alt={signature.display_name || "Avatar"}
                      />
                    ) : null}
                    <AvatarFallback className="bg-gradient-to-br from-purple-400 to-purple-600 dark:from-purple-700 dark:to-purple-900 text-white">
                      {(signature.display_name || "A").charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <FanTooltip
                    signature={signature}
                    isVisible={hoveredSignature === signature.id}
                    onMouseEnter={handleTooltipMouseEnter}
                    onMouseLeave={handleTooltipMouseLeave}
                  />
                </div>

                <div className="flex flex-col">
                  <div className="flex items-center">
                    <span className="font-semibold text-sm text-gray-900 dark:text-gray-100">
                      {signature.display_name}
                    </span>
                    {isCurrentUser && (
                      <Badge variant="outline" className="ml-2 text-xs px-2 py-0 bg-transparent">
                        You
                      </Badge>
                    )}
                  </div>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {signature.created_at && formatDistanceToNow(new Date(signature.created_at), { addSuffix: true })}
                  </span>
                </div>
              </div>

              {/* Comment content section */}
              <div className="relative">
                <svg
                  className="absolute -top-1 -left-1 h-6 w-6 text-purple-200 dark:text-purple-800/70"
                  fill="currentColor"
                  viewBox="0 0 32 32"
                >
                  <path d="M9.352 4C4.456 7.456 1 13.12 1 19.36c0 5.088 3.072 8.064 6.624 8.064 3.36 0 5.856-2.688 5.856-5.856 0-3.168-2.208-5.472-5.088-5.472-.576 0-1.344.096-1.536.192.48-3.264 3.552-7.104 6.624-9.024L9.352 4zm16.512 0c-4.8 3.456-8.256 9.12-8.256 15.36 0 5.088 3.072 8.064 6.624 8.064 3.264 0 5.856-2.688 5.856-5.856 0-3.168-2.304-5.472-5.184-5.472-.576 0-1.248.096-1.44.192.48-3.264 3.456-7.104 6.528-9.024L25.864 4z" />
                </svg>
                <p className="text-gray-800 dark:text-gray-200 text-lg leading-relaxed pl-6 italic font-normal">
                  {signature.comment}
                </p>
              </div>

              {/* Action buttons section - new section at the bottom */}
              <div className="flex items-center justify-between mt-6 pt-4 border-t border-gray-100 dark:border-gray-800">
                <div className="flex items-center space-x-4">
                  <button
                    className={`flex flex-row items-center ${isLiked
                      ? "text-purple-600 dark:text-purple-600"
                      : "text-gray-500 hover:text-purple-600 dark:hover:text-purple-600"
                      } transition-colors rounded-full px-2 py-1 hover:bg-black/80 dark:hover:bg-black/90 group`}
                    onClick={() => handleLike(signature.id)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill={isLiked ? "currentColor" : "none"}
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="feather feather-heart group-hover:text-white transition-colors"
                    >
                      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                    </svg>
                    <span className={"ml-1 text-sm font-medium group-hover:text-white transition-colors"}>
                      {likeCounts[signature.id] || 0}
                    </span>
                  </button>

                  <button className="flex items-center space-x-1.5 text-gray-500 hover:text-red-500 dark:hover:text-red-400 transition-colors">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="feather feather-flag"
                    >
                      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path>
                      <line x1="4" y1="22" x2="4" y2="15"></line>
                    </svg>
                    <span className="text-xs font-medium">Report</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={() => { }}
        title="Log in to continue"
        description="Please log in to interact with petitions"
        allowEditEmail={true}
      />

    </div>
  );
} 
