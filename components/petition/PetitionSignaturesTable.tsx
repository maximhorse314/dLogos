// @ts-nocheck
import { useState, useMemo, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";

const isAddress = (value: string): boolean => /^0x[a-fA-F0-9]{40}$/.test(value);
import { ChevronDown, ChevronUp, MoreVertical, Flag, Edit, Star, ChevronRight, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { PetitionSignature } from "@/interfaces/petition";
import { useAuthState } from "@/hooks/useAuthState";
import { format } from "date-fns";
import { frontendAuthService } from "@/services/frontendAuthService";
import { useToast } from "@/components/ui/use-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import useSWRMutation from "swr/mutation";
import useSWR from "swr";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { ApiResponse } from "@/types/api";
import { DISCORD_INVITE_URL } from "@/constants/community";
import { Checkbox } from "@/components/ui/checkbox";
import { 
  formatAddress,
  generateDisplayName,
} from "@/utils/utils";

type SortField = "amount" | "created_at" | "name";
type SortDirection = "asc" | "desc";

interface PetitionSignaturesTableProps {
  petitionSlug: string;
  onEditClick?: (signature: PetitionSignature) => void;
  highlightedSupporterId?: string | null;
  isCreator?: boolean;
}

interface SignaturesPaginationResponse {
  signatures: PetitionSignature[];
  pagination: {
    total_count: number;
    total_pages: number;
    current_page: number;
    items_per_page: number;
  };
}

const featureSignature = async (url: string, { arg }: { arg: any }) => {
  try {
    const { session, signatureId } = arg;

    if (!session) {
      throw new Error("Authentication required");
    }

    const response = await fetch(`${url}/${signatureId}/feature`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session.access_token}`
      }
    });

    const data = await response.json();

    if (!data.success) {
      throw new Error(data.message || data.error || "Failed to feature signature");
    }

    return data.data;
  } catch (error) {
    console.error("Error featuring signature:", error);
    throw error;
  }
};

export function PetitionSignaturesTable({
  petitionSlug,
  onEditClick,
  highlightedSupporterId,
  isCreator = false,
}: PetitionSignaturesTableProps) {
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const { userInfo, userSignedIn } = useAuthState();
  const { toast } = useToast();
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [withComment, setWithComment] = useState(true);

  // Add state for tracking expanded comments
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});

  // State for tracking liked signatures and their like counts
  const [likedSignatures, setLikedSignatures] = useState<Record<string, boolean>>({});
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [isLoadingLikes, setIsLoadingLikes] = useState(false);

  // Helper function to determine display name for signatures
  const getSignatureDisplayName = (signature: PetitionSignature): string => {
    // First check if signature is public
    if (!signature.is_public) {
      return "Anonymous";
    }

    // Priority 1: Use display_name if available (this is what user chose to display)
    if (signature.display_name && signature.display_name !== "Anonymous") {
      return isAddress(signature.display_name) ? formatAddress(signature.display_name) : signature.display_name;
    }

    return generateDisplayName(signature.signer);
  };

  const signaturesUrl = useMemo(() => {
    let url = `/api/v2/petitions/${petitionSlug}/signatures?page=${page}&limit=${limit}`;
    if (withComment) {
      url += "&with_comment=true";
    }
    return url;
  }, [petitionSlug, page, limit, withComment]);

  // Fetch signatures with pagination
  const { data: signaturesData, error: signaturesError, isLoading: isLoadingSignatures, mutate: mutateSignatures } = 
    useSWR<ApiResponse<SignaturesPaginationResponse>>(
      signaturesUrl,
      // {
      //   revalidateOnFocus: false,
      //   revalidateOnReconnect: true,
      // }
    );

  const signatures = signaturesData?.data?.signatures || [];
  const totalPages = signaturesData?.data?.pagination?.total_pages || 1;
  const totalCount = signaturesData?.data?.pagination?.total_count || 0;

  // Handle filter changes
  const handleFilterChange = (checked: boolean) => {
    setWithComment(checked);
    // Reset to first page when filter changes
    setPage(1);
  };

  // Initialize like counts to 0 for all signatures
  useEffect(() => {
    if (!signatures || signatures.length === 0) return;
    
    const initialCounts: Record<string, number> = {};
    signatures.forEach((signature: PetitionSignature) => {
      initialCounts[signature.id] = 0;
    });
    
    setLikeCounts(initialCounts);
  }, [signatures]);

  // Toggle comment expansion
  const toggleComment = (signatureId: string) => {
    setExpandedComments(prev => ({
      ...prev,
      [signatureId]: !prev[signatureId]
    }));
  };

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
        const signatureIds = signatures.map((signature: PetitionSignature) => signature.id);

        // Process signatures in batches
        for (let i = 0; i < signatureIds.length; i += batchSize) {
          const batchIds = signatureIds.slice(i, i + batchSize);

          const results = await Promise.allSettled(
            batchIds.map((signatureId: string) => fetchSignatureLikes(signatureId))
          );

          // Process results
          results.forEach((result: PromiseSettledResult<any>, index: number) => {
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

  const isCurrentUserSignature = (signerId: string) => {
    return userInfo && userInfo.id === signerId;
  };

  const sortedSignatures = useMemo(() => {
    if (!signatures) return [];

    return [...signatures].sort((a, b) => {
      if (sortField === "amount") {
        return sortDirection === "asc" ? (a.amount || 0) - (b.amount || 0) : (b.amount || 0) - (a.amount || 0);
      } else if (sortField === "created_at") {
        return sortDirection === "asc"
          ? new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          : new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      } else if (sortField === "name") {
        const nameA = getSignatureDisplayName(a);
        const nameB = getSignatureDisplayName(b);
        return sortDirection === "asc"
          ? nameA.localeCompare(nameB)
          : nameB.localeCompare(nameA);
      }
      return 0;
    });
  }, [signatures, sortField, sortDirection, getSignatureDisplayName]);

  // Pagination handlers
  const goToNextPage = () => {
    if (page < totalPages) {
      setPage(page + 1);
    }
  };

  const goToPreviousPage = () => {
    if (page > 1) {
      setPage(page - 1);
    }
  };

  const goToPage = (pageNumber: number) => {
    if (pageNumber >= 1 && pageNumber <= totalPages) {
      setPage(pageNumber);
    }
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
    // Reset to first page when sorting changes
    // setPage(1);
  };

  const { trigger: triggerFeature, isMutating: isFeaturingSignature } = useSWRMutation(
    "/api/v2/signatures",
    featureSignature
  );

  const handleFeature = async (signatureId: string) => {
    try {
      const { data: { session } } = await frontendAuthService.getSession();
      if (!session) {
        setShowAuthDialog(true);
        return;
      }
      await triggerFeature({ session, signatureId });

      toast({
        title: "Signature featured",
        description: "The signature has been successfully featured",
        variant: "default",
      });
    } catch (error) {
      console.error("Failed to feature signature:", error);

      toast({
        title: "Failed to feature signature",
        description: error instanceof Error ? error.message : "An unknown error occurred",
        variant: "destructive",
      });
    }
  };

  if (isLoadingSignatures) {
    return (
      <p className="text-gray-600 dark:text-muted-foreground text-center py-6">
        Loading signatures...
      </p>
    );
  }

  if (signaturesError) {
    return (
      <p className="text-red-600 dark:text-red-400 text-center py-6">
        Error loading signatures. Please try again.
      </p>
    );
  }

  if (!signatures || signatures.length === 0) {
    return (
      <div className="w-full">
        <div className="w-full mb-4 flex items-center">
          <div className="flex items-center space-x-2">
            <Checkbox 
              id="show-comments-only" 
              checked={withComment} 
              onCheckedChange={handleFilterChange}
            />
            <label 
              htmlFor="show-comments-only" 
              className="text-sm font-medium text-gray-700 dark:text-muted-foreground cursor-pointer"
            >
              Only show signatures with comments
            </label>
          </div>
        </div>
        <p className="text-gray-600 dark:text-muted-foreground text-center py-6">
          No signatures yet. Be the first to support this petition!
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="w-full mb-4 flex items-center">
        <div className="flex items-center space-x-2">
          <Checkbox 
            id="show-comments-only" 
            checked={withComment} 
            onCheckedChange={handleFilterChange}
          />
          <label 
            htmlFor="show-comments-only" 
            className="text-sm font-medium text-gray-700 dark:text-muted-foreground cursor-pointer"
          >
            Only show signatures with comments
          </label>
        </div>
      </div>
      
      <div className="w-full overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b">
              <th className="text-center py-3 px-1 w-[40px] sm:w-[50px]">
                <span className="sr-only">Likes</span>
              </th>
              <th className="text-left py-3 px-2 sm:px-4 w-[45%] sm:w-[50%]">
                <Button
                  variant="ghost"
                  size="sm"
                  className="flex items-center gap-1 font-medium text-gray-700 dark:text-muted-foreground text-sm sm:text-base"
                  onClick={() => toggleSort("name")}
                >
                  <span className="hidden sm:inline">SIGNER</span>
                  <span className="sm:hidden">NAME</span>
                  {sortField === "name" ? (
                    sortDirection === "asc" ? <ChevronUp size={16} /> : <ChevronDown size={16} />
                  ) : (
                    <ChevronDown size={16} />
                  )}
                </Button>
              </th>
              <th className="text-center py-3 px-1 sm:px-4 w-[25%] sm:w-[25%] hidden sm:table-cell">
                <Button
                  variant="ghost"
                  size="sm"
                  className="flex items-center gap-1 font-medium text-gray-700 dark:text-muted-foreground mx-auto text-sm sm:text-base"
                  onClick={() => toggleSort("created_at")}
                >
                  <span className="hidden sm:inline">DATE</span>
                  <span className="sm:hidden">DATE</span>
                  {sortField === "created_at" ? (
                    sortDirection === "asc" ? <ChevronUp size={16} /> : <ChevronDown size={16} />
                  ) : (
                    <ChevronDown size={16} />
                  )}
                </Button>
              </th>
              <th className="w-[30px] sm:w-[40px]">
                <span className="sr-only">Options</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedSignatures.map((signature: PetitionSignature) => {
              const isLiked = likedSignatures[signature.id] || false;
              const likeCount = likeCounts[signature.id] || 0;
              const isCurrentUser = isCurrentUserSignature(signature.signer_id);
              const isExpanded = expandedComments[signature.id] || false;

              return (
                <tr
                  key={signature.id}
                  id={`supporter-${signature.signer_id}`}
                  className={`border-b hover:bg-muted/10 transition-colors ${highlightedSupporterId === signature.signer_id
                      ? "bg-purple-100/40 dark:bg-purple-900/20 animate-pulse-slow"
                      : ""
                    }`}
                >
                  <td className="py-3 sm:py-4 px-1 text-center align-middle">
                    <div className="flex flex-col items-center">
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
                    </div>
                  </td>
                  <td className="py-3 sm:py-4 px-2 sm:px-4 align-middle w-[45%] sm:w-[50%]">
                    <div className="flex flex-col">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 mb-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm sm:text-base">{getSignatureDisplayName(signature)}</span>
                          <span 
                            className="text-gray-500 dark:text-gray-400 text-sm sm:text-base italic font-light transform -rotate-2 opacity-70"
                            style={{ 
                              fontFamily: "Brush Script MT, Lucida Handwriting, cursive",
                              letterSpacing: "0.5px"
                            }}
                          >
                            {getSignatureDisplayName(signature)}
                          </span>
                        </div>

                        {signature.signer?.x_handle && (
                          <a
                            href={`https://twitter.com/${signature.signer?.x_handle.replace("@", "")}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs sm:text-sm inline-flex items-center rounded px-1.5 sm:px-2 py-0.5 transition-all duration-200 hover:bg-primary/10 hover:text-primary-600 dark:hover:bg-primary/20 dark:hover:text-primary-400 ml-0"
                          >
                            <div className="w-3.5 h-3.5 flex items-center justify-center mr-1">
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                              </svg>
                            </div>
                            <span className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 transition-colors duration-200">({signature.signer?.x_handle})</span>
                          </a>
                        )}

                        <span className="text-xs text-gray-500 dark:text-gray-400 sm:hidden mt-1">
                          {format(new Date(signature.created_at), "dd/MM/yy")}
                        </span>
                      </div>

                      {signature.comment && (
                        <div className="mt-1 mb-2">
                          <p className={`text-xs sm:text-sm text-gray-600 dark:text-muted-foreground ${!isExpanded && "line-clamp-2 sm:line-clamp-3"}`}>
                            {signature.comment}
                          </p>
                          {signature.comment.length > 80 && (
                            <button
                              onClick={() => toggleComment(signature.id)}
                              className="text-xs text-primary flex items-center mt-1 hover:underline"
                            >
                              {isExpanded ? "Show less" : "Read more"}
                              <ChevronRight size={12} className={`ml-0.5 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="py-3 sm:py-4 px-1 sm:px-4 text-center hidden sm:table-cell align-middle w-[25%] sm:w-[25%]">
                    <span className="text-xs sm:text-sm text-gray-600 dark:text-muted-foreground">
                      {format(new Date(signature.created_at), "dd/MM/yy")}
                    </span>
                  </td>
                  <td className="py-3 sm:py-4 px-1 sm:px-2 text-right align-middle">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-7 w-7 sm:h-8 sm:w-8 hover:bg-muted/30">
                          <MoreVertical size={16} />
                          <span className="sr-only">Open menu</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-[160px]">
                        {isCurrentUser && onEditClick && (
                          <>
                            <DropdownMenuItem onClick={() => onEditClick(signature)}>
                              <Edit size={14} className="mr-2" />
                              Edit Signature
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                          </>
                        )}
                        {isCreator && (
                          <>
                            <DropdownMenuItem
                              onClick={() => handleFeature(signature.id)}
                              disabled={isFeaturingSignature}
                            >
                              <Star size={14} className="mr-2" />
                              Feature
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                          </>
                        )}
                        <DropdownMenuItem
                          className="pointertext-red-500 dark:text-red-400 focus:text-red-500 dark:focus:text-red-400"
                          onClick={() => window.open(DISCORD_INVITE_URL, "_blank")}
                        >
                          <Flag size={14} className="mr-2" />
                          Report
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4 px-2">
          <div className="text-sm text-gray-600 dark:text-gray-400">
            Showing {signatures.length} of {totalCount} signatures
          </div>
          <div className="flex items-center space-x-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={goToPreviousPage}
              disabled={page <= 1}
            >
              <ChevronLeftIcon className="h-4 w-4" />
              <span className="sr-only">Previous page</span>
            </Button>
            
            <div className="flex items-center">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                // Show pages around the current page
                let pageNumber;
                
                if (totalPages <= 5) {
                  // If we have 5 or fewer pages, show all
                  pageNumber = i + 1;
                } else {
                  // Calculate which pages to show
                  if (page <= 3) {
                    // If current page is near the beginning
                    pageNumber = i + 1;
                  } else if (page >= totalPages - 2) {
                    // If current page is near the end
                    pageNumber = totalPages - 4 + i;
                  } else {
                    // If current page is in the middle
                    pageNumber = page - 2 + i;
                  }
                }
                
                return (
                  <Button
                    key={pageNumber}
                    variant={page === pageNumber ? "default" : "outline"}
                    size="sm"
                    className="h-8 w-8 p-0 mx-0.5"
                    onClick={() => goToPage(pageNumber)}
                  >
                    {pageNumber}
                  </Button>
                );
              })}
            </div>
            
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={goToNextPage}
              disabled={page >= totalPages}
            >
              <ChevronRightIcon className="h-4 w-4" />
              <span className="sr-only">Next page</span>
            </Button>
          </div>
        </div>
      )}

      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={() => {}}
        title="Log in to continue"
        description="Please log in to interact with petitions"
        allowEditEmail={true}
      />
    </>
  );
} 
