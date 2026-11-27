/**
 * Recently Visited Tracking Utility
 * 
 * Tracks up to 8 podcasts and 8 speakers that users visit.
 * Stores minimal data in localStorage, with real data fetched on dashboard.
 */

// Type for recently visited items stored in localStorage
export interface RecentlyVisitedItem {
  id: string;           // podcast.id or profile.id
  slug: string;         // podcast.slug or profile.username/x_handle
  name: string;         // display name
  type: "podcasts" | "speakers";
  href: string;         // full URL path
  image?: string;       // image URL
  visitedAt: number;    // timestamp
}

// localStorage keys
const RECENTLY_VISITED_PODCASTS_KEY = "dlogos_recently_visited_podcasts";
const RECENTLY_VISITED_SPEAKERS_KEY = "dlogos_recently_visited_speakers";
const MAX_ITEMS_PER_TYPE = 8;

/**
 * Get recently visited podcasts from localStorage
 */
export const getRecentlyVisitedPodcasts = (): RecentlyVisitedItem[] => {
  if (typeof window === "undefined") return [];
  try {
    const stored = localStorage.getItem(RECENTLY_VISITED_PODCASTS_KEY);
    if (!stored) return [];
    return JSON.parse(stored);
  } catch {
    return [];
  }
};

/**
 * Get recently visited speakers from localStorage
 */
export const getRecentlyVisitedSpeakers = (): RecentlyVisitedItem[] => {
  if (typeof window === "undefined") return [];
  try {
    const stored = localStorage.getItem(RECENTLY_VISITED_SPEAKERS_KEY);
    if (!stored) return [];
    return JSON.parse(stored);
  } catch {
    return [];
  }
};

/**
 * Get all recently visited items (podcasts + speakers) sorted by visitedAt
 */
export const getAllRecentlyVisited = (): RecentlyVisitedItem[] => {
  const podcasts = getRecentlyVisitedPodcasts();
  const speakers = getRecentlyVisitedSpeakers();
  return [...podcasts, ...speakers].sort((a, b) => b.visitedAt - a.visitedAt);
};

/**
 * Track a podcast visit
 */
export const trackPodcastVisit = (podcast: {
  id: string;
  slug: string;
  name: string;
  image_url?: string;
}) => {
  if (typeof window === "undefined") return;
  try {
    const current = getRecentlyVisitedPodcasts();
    
    // Remove existing entry if present
    const filtered = current.filter(i => i.id !== podcast.id);
    
    // Create new item
    const newItem: RecentlyVisitedItem = {
      id: podcast.id,
      slug: podcast.slug,
      name: podcast.name,
      type: "podcasts",
      href: `/podcasts/${podcast.slug}`,
      image: podcast.image_url,
      visitedAt: Date.now(),
    };
    
    // Add new entry at the beginning, keep max items
    const updated = [newItem, ...filtered].slice(0, MAX_ITEMS_PER_TYPE);
    localStorage.setItem(RECENTLY_VISITED_PODCASTS_KEY, JSON.stringify(updated));
    
    // Dispatch event for cross-component sync
    window.dispatchEvent(new CustomEvent("recentlyVisitedChanged"));
  } catch (e) {
    console.error("Failed to track podcast visit:", e);
  }
};

/**
 * Track a speaker/profile visit
 */
export const trackSpeakerVisit = (profile: {
  id: string;
  username?: string;
  x_handle?: string;
  first_name?: string;
  last_name?: string;
  image_url?: string;
}) => {
  if (typeof window === "undefined") return;
  try {
    const current = getRecentlyVisitedSpeakers();
    
    // Remove existing entry if present
    const filtered = current.filter(i => i.id !== profile.id);
    
    // Generate display name
    const displayName = profile.first_name && profile.last_name
      ? `${profile.first_name} ${profile.last_name}`
      : profile.first_name || profile.last_name || profile.username || profile.x_handle || "Unknown";
    
    // Generate slug/href - prefer username, fallback to x_handle
    const slug = profile.username || profile.x_handle?.replace("@", "") || profile.id;
    
    // Create new item
    const newItem: RecentlyVisitedItem = {
      id: profile.id,
      slug: slug,
      name: displayName,
      type: "speakers",
      href: `/profiles/${slug}`,
      image: profile.image_url,
      visitedAt: Date.now(),
    };
    
    // Add new entry at the beginning, keep max items
    const updated = [newItem, ...filtered].slice(0, MAX_ITEMS_PER_TYPE);
    localStorage.setItem(RECENTLY_VISITED_SPEAKERS_KEY, JSON.stringify(updated));
    
    // Dispatch event for cross-component sync
    window.dispatchEvent(new CustomEvent("recentlyVisitedChanged"));
  } catch (e) {
    console.error("Failed to track speaker visit:", e);
  }
};

/**
 * Clear all recently visited items
 */
export const clearRecentlyVisited = () => {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(RECENTLY_VISITED_PODCASTS_KEY);
    localStorage.removeItem(RECENTLY_VISITED_SPEAKERS_KEY);
    window.dispatchEvent(new CustomEvent("recentlyVisitedChanged"));
  } catch (e) {
    console.error("Failed to clear recently visited:", e);
  }
};

/**
 * Custom event name for listening to changes
 */
export const RECENTLY_VISITED_CHANGED_EVENT = "recentlyVisitedChanged";

