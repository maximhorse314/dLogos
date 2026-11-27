// ============================================
// DOMAIN TYPES - Speaker Entity
// ============================================

/**
 * Domain data for a speaker (from API/database)
 */
export interface Speaker {
  id?: string;
  name: string;
  description?: string;
  imageUrl: string;
  bio?: string;
}

/**
 * Domain data for a media/podcast (from API/database)
 */
export interface Media {
  id?: string;
  title: string;
  logoUrl: string;
  description?: string;
}

/**
 * Domain data for speaker nomination/appearance
 */
export interface SpeakerNomination {
  speaker: Speaker;
  media: Media;
  voteCount?: number;
  fanCount?: number;
  status?: "pending" | "active" | "live";
}

// Legacy type for backward compatibility (can be removed after migration)
export interface SpeakerData {
  speakerName: string;
  speakerDescription?: string;
  speakerImageSrc: string;
  speakerImageAlt?: string;
  mediaTitle: string;
  mediaLogoSrc: string;
  voteCount: number;
  onVoteClick: () => void;
  // Optional fields for linking to nomination pages
  podcastSlug?: string;
  xHandle?: string;
}
