// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR, { useSWRConfig } from "swr";
import useSWRMutation from "swr/mutation";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";
import { getFEAccessToken } from "@/utils/auth";
import { KOLFavorite } from "@/interfaces/petition";

import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { KOL_FAVORITES_UPDATED_EVENT } from "@/hooks/useKOLFavorites";

// Fetcher function for SWR GET requests
async function fetcher(url: string, accessToken?: string) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  
  if (accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  const response = await fetch(url, { headers });
  
  if (!response.ok) {
    if (response.status === 404) {
      return null; // Not favorited
    }
    const error = await response.json();
    throw new Error(error.error || "Failed to fetch KOL favorite");
  }
  
  const result = await response.json();
  return result.success ? result.data : null;
}

// Mutation function for adding favorites
async function addFavoriteMutation(
  url: string,
  { arg }: {
    arg: {
      data: { identifier: string; comment?: string },
      accessToken: string,
    }
  }
) {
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
  
  const result = await response.json();
  
  if (!response.ok) {
    throw new Error(result.message || result.error || "Failed to favorite KOL");
  }
  
  return result.data;
}

// Mutation function for removing favorites
async function removeFavoriteMutation(
  url: string,
  { arg }: {
    arg: {
      data: { identifier: string },
      accessToken: string,
    }
  }
) {
  const { data, accessToken } = arg;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const response = await fetch(url, {
    method: "DELETE",
    headers: {
      ...headers,
      "Authorization": `Bearer ${accessToken}`
    },
    body: JSON.stringify(data),
  });
  
  const result = await response.json();
  
  if (!response.ok) {
    throw new Error(result.message || result.error || "Failed to unfavorite KOL");
  }
  
  return result.data;
}

interface UseKOLFavoriteReturn {
  isFavorited: boolean;
  favorite: KOLFavorite | null;
  isLoading: boolean;
  addFavorite: (comment?: string, speakerData?: any) => Promise<boolean>;
  removeFavorite: () => Promise<boolean>;
  toggleFavorite: (comment?: string, speakerData?: any) => Promise<boolean>;
}

/**
 * @param xHandle Slug-or-handle identifier for the speaker (slug preferred —
 *                X-less speakers have no handle). The favorites API resolves
 *                either form.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useKOLFavorite(xHandle: string, options?: { disableToasts?: boolean }): UseKOLFavoriteReturn {
  const { userSignedIn, userInfo } = useAuthState();
  const { mutate: globalMutate } = useSWRConfig();
  const disableToasts = options?.disableToasts || false;

  // Construct SWR key for checking favorite status
  const swrKey = userSignedIn && userInfo?.id && xHandle
    ? `/api/v2/kols/favorites/${userInfo.id}?identifier=${encodeURIComponent(xHandle)}`
    : null;

  // SWR query for checking favorite status
  const { 
    data: favorite, 
    error, 
    mutate,
    isLoading: isLoadingFavorite 
  } = useSWR(
    swrKey,
    (url) => fetcher(url),
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );

  // A list-cache row refers to this hook's speaker when it matches the
  // identifier by handle, slug, or (once known) the canonical profile id.
  const favMatchesIdentifier = (fav: KOLFavorite) =>
    (!!fav.x_handle && fav.x_handle === xHandle) ||
    fav.speaker?.slug === xHandle ||
    (!!fav.speaker_profile_id &&
      fav.speaker_profile_id === (favorite as KOLFavorite | null)?.speaker_profile_id);

  // SWR mutations for add and remove favorites
  const { trigger: addFavoriteTrigger, isMutating: isAdding } = useSWRMutation(
    "/api/v2/kols/favorites/",
    addFavoriteMutation
  );

  const { trigger: removeFavoriteTrigger, isMutating: isRemoving } = useSWRMutation(
    "/api/v2/kols/favorites/",
    removeFavoriteMutation
  );

  // Derived state
  const isFavorited = !!favorite;
  const isLoading = isLoadingFavorite || isAdding || isRemoving;

  // Add KOL to favorites
  const addFavorite = async (comment?: string, speakerData?: any): Promise<boolean> => {
    try {
      if (!userSignedIn) {
        if (!disableToasts) {
          toast({
            title: "Authentication required",
            description: "Please log in to favorite KOLs",
            variant: "destructive"
          });
        }
        return false;
      }
      // No identifier means the caller couldn't name the speaker — nothing to
      // favorite (do NOT show the auth toast; the user may well be signed in).
      if (!xHandle) {
        return false;
      }
      
      if (isFavorited) {
        if (!disableToasts) {
          toast({
            title: "Already favorited",
            description: "You have already favorited this KOL",
          });
        }
        return false;
      }

      const accessToken = await getFEAccessToken();

      // Optimistically update local cache before the request. The identifier
      // may be a slug — only stamp x_handle when it looks like a handle.
      mutate(
        {
          x_handle: xHandle.startsWith("@") ? xHandle : speakerData?.x_handle ?? null,
          comment: comment || undefined,
          ...(speakerData && { speaker: speakerData }),
        } as KOLFavorite,
        false
      );

      // Optimistically update the favorites list cache WITHOUT refetching
      if (userInfo?.id) {
        const favoritesListKey = `/api/v2/kols/favorites/${userInfo.id}`;
        
        // Update the cache with optimistic data - add the speaker immediately
        globalMutate(
          favoritesListKey,
          (currentData: any) => {
            if (!currentData?.success || !Array.isArray(currentData?.data)) {
              return currentData;
            }

            // Check if speaker already exists
            const speakerExists = currentData.data.some(favMatchesIdentifier);

            if (speakerExists) {
              return currentData;
            }

            // Add the new speaker to the list with data from search results
            const optimisticSpeaker: Partial<KOLFavorite> = {
              id: `temp-${Date.now()}`, // Temporary ID
              x_handle: xHandle.startsWith("@") ? xHandle : speakerData?.x_handle ?? null,
              profile_id: userInfo.id,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              comment: comment || undefined,
              // Include speaker data if provided (from search results)
              ...(speakerData && { speaker: speakerData }),
            };

            return {
              ...currentData,
              data: [optimisticSpeaker, ...currentData.data], // Add to beginning
            };
          },
          { revalidate: false } // Don't refetch yet - update optimistically
        );
      }

      const result = await addFavoriteTrigger({
        data: {
          identifier: xHandle,
          comment: comment || undefined
        },
        accessToken
      });

      // Update the local cache with the actual result
      mutate(result, false);

      // Update the favorites list cache with actual data from API
      if (userInfo?.id) {
        const favoritesListKey = `/api/v2/kols/favorites/${userInfo.id}`;
        
        // Replace the optimistic entry with real data, preserving speaker info
        globalMutate(
          favoritesListKey,
          (currentData: any) => {
            if (!currentData?.success || !Array.isArray(currentData?.data)) {
              return currentData;
            }

            // Find the temporary optimistic entry to preserve speaker data
            const tempEntry = currentData.data.find(
              (fav: KOLFavorite) => typeof fav.id === "string" && fav.id.startsWith("temp-") && favMatchesIdentifier(fav)
            );

            // Remove the temporary optimistic entry
            const filteredData = currentData.data.filter(
              (fav: KOLFavorite) => typeof fav.id === "string" && !fav.id.startsWith("temp-")
            );

            // Check if the real entry already exists
            const realEntryExists = filteredData.some(
              (fav: KOLFavorite) => fav.id === result?.id || favMatchesIdentifier(fav)
            );

            if (realEntryExists) {
              return { ...currentData, data: filteredData };
            }

            // Merge API result with speaker data from optimistic update
            // The API only returns the basic favorite record, so we must preserve speaker data
            const mergedResult: KOLFavorite = {
              ...result,
              // Always use speaker data from optimistic update since API doesn't return it
              speaker: tempEntry?.speaker || result.speaker,
            };

            return {
              ...currentData,
              data: [mergedResult, ...filteredData],
            };
          },
          { revalidate: false } // Still no refetch needed
        );

        // Emit event to notify useKOLFavorites hook to revalidate
        window.dispatchEvent(new Event(KOL_FAVORITES_UPDATED_EVENT));
      }

      // Capture analytics event for successful favorite add
      if (userInfo?.id) {
        captureEvent(ANALYTICS_EVENTS.speakers.favoriteToggle, {
          action: "add",
          user_id: userInfo.id,
          user_email: userInfo.email,
          user_x_handle: userInfo.x_handle,
          user_username: userInfo.username,
          speaker_id: result?.id,
          speaker_username: result?.username ?? null,
          speaker_email: result?.email ?? null,
          speaker_x_handle: result?.x_handle ?? null,
          source: "use_kol_favorite:add",
          timestamp: new Date().toISOString(),
        });
      }
      
      if (!disableToasts) {
        toast({
          title: "Speaker favorited!",
          description: "Added to your favorite speakers",
        });
      }
      return true;
    } catch (error) {
      console.error("Error adding favorite:", error);
      if (!disableToasts) {
        toast({
          title: "Error",
          description: (error as Error).message || "Failed to favorite KOL",
          variant: "destructive"
        });
      }
      return false;
    }
  };

  // Remove KOL from favorites
  const removeFavorite = async (): Promise<boolean> => {
    try {
      if (!userSignedIn) {
        if (!disableToasts) {
          toast({
            title: "Authentication required",
            description: "Please log in to manage favorites",
            variant: "destructive"
          });
        }
        return false;
      }
      if (!xHandle) {
        return false;
      }
      
      if (!isFavorited) {
        if (!disableToasts) {
          toast({
            title: "Not favorited",
            description: "This KOL is not in your favorites",
          });
        }
        return false;
      }

      const accessToken = await getFEAccessToken();

      // Optimistically update local cache before the request
      mutate(null, false);

      // Optimistically update the favorites list cache WITHOUT refetching
      if (userInfo?.id) {
        const favoritesListKey = `/api/v2/kols/favorites/${userInfo.id}`;
        
        // Update the cache with optimistic data - remove the speaker immediately
        globalMutate(
          favoritesListKey,
          (currentData: any) => {
            if (!currentData?.success || !Array.isArray(currentData?.data)) {
              return currentData;
            }

            // Remove the speaker from the list
            return {
              ...currentData,
              data: currentData.data.filter(
                (fav: KOLFavorite) => !favMatchesIdentifier(fav)
              ),
            };
          },
          { revalidate: false } // Don't refetch - update optimistically
        );
      }

      await removeFavoriteTrigger({
        data: {
          identifier: xHandle
        },
        accessToken
      });

      // Emit event to notify useKOLFavorites hook to revalidate
      // Only after successful API call
      window.dispatchEvent(new Event(KOL_FAVORITES_UPDATED_EVENT));

      // Capture analytics event for successful favorite remove
      if (userInfo?.id) {
        captureEvent(ANALYTICS_EVENTS.speakers.favoriteToggle, {
          x_handle: xHandle,
          action: "remove",
          user_id: userInfo.id,
          user_email: userInfo.email,
          user_x_handle: userInfo.x_handle,
          source: "use_kol_favorite:remove",
          timestamp: new Date().toISOString(),
        });
      }
      
      if (!disableToasts) {
        toast({
          title: "Speaker unfavorited!",
          description: "Removed from your favorite speakers",
        });
      }
      return true;
    } catch (error) {
      console.error("Error removing favorite:", error);
      if (!disableToasts) {
        toast({
          title: "Error",
          description: (error as Error).message || "Failed to unfavorite KOL",
          variant: "destructive"
        });
      }
      return false;
    }
  };

  // Toggle favorite status
  const toggleFavorite = async (comment?: string, speakerData?: any): Promise<boolean> => {
    if (isFavorited) {
      return await removeFavorite();
    } else {
      return await addFavorite(comment, speakerData);
    }
  };

  return {
    isFavorited,
    favorite,
    isLoading,
    addFavorite,
    removeFavorite,
    toggleFavorite,
  };
} 
