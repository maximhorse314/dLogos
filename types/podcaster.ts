// ============================================
// DOMAIN TYPES - Podcast Entity
// ============================================

/**
 * Domain data for a podcast (from API/database)
 */
export interface Podcast {
  id: string;
  title: string;
  imageUrl: string;
  description?: string;
  nomineesCount?: number;
}

// Legacy type for backward compatibility (can be removed after migration)
export interface PodcasterData {
  id: string;
  title: string;
  imageUrl: string;
  nomineesCount: number;
  imageAlt?: string;
  votesCount?: number;
}
