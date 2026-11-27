import type { MediaItem } from "@/interfaces/petition";
import type { PodcastMoment, PodcastEmbeddedMedia } from "@/interfaces/podcast";
import type { KOLMoment } from "@/interfaces/kol";

/**
 * Union type for all media-related items that can be displayed in media grids.
 * This type is used throughout the codebase for consistency.
 */
export type MediaGridItem = MediaItem | PodcastMoment | KOLMoment | PodcastEmbeddedMedia;

