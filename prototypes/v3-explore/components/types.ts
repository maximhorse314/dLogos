// V3 Explore Page — Type Definitions
import type { HottestNomination } from "@/hooks/useHottestNominees";
import type { HottestSigner } from "@/hooks/useHottestSigners";
import type { Podcast } from "@/interfaces/podcast";
import type { Topic } from "@/interfaces/podcast";

// --- Dream Guest (hardcoded seed data) ---
export interface DreamGuest {
  id: string;
  guestName: string;
  field: string;
  podcastName: string;
  podcastSlug?: string;
  rationale: string;
}

// --- Explore page state ---
export type ExploreTab = "all" | "nominations" | "podcasts" | "speakers" | "fans";
export type ExploreSortBy = "top" | "trending" | "new";

// Re-export for convenience
export type { HottestNomination, HottestSigner, Podcast, Topic };
