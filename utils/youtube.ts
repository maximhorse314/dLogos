// Utility functions for YouTube video metadata

export interface YouTubeVideoData {
  title: string;
  author_name: string;
  author_url: string;
  thumbnail_url: string;
  html: string;
  width: number;
  height: number;
}

/**
 * Extract video ID from various YouTube URL formats
 */
export function getYouTubeVideoId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
    /youtube\.com\/watch\?.*v=([^&\n?#]+)/,
    /youtube\.com\/shorts\/([^&\n?#]+)/, // Support for YouTube Shorts
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}

/**
 * Fetch YouTube video metadata using oEmbed API
 */
export async function fetchYouTubeVideoData(url: string): Promise<YouTubeVideoData | null> {
  try {
    // Validate that it's a YouTube URL
    const videoId = getYouTubeVideoId(url);
    if (!videoId) {
      throw new Error("Invalid YouTube URL");
    }

    // Use YouTube's oEmbed API (no authentication required)
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    
    const response = await fetch(oembedUrl);
    
    if (!response.ok) {
      throw new Error(`Failed to fetch video data: ${response.status}`);
    }
    
    const data: YouTubeVideoData = await response.json();
    return data;
  } catch (error) {
    console.error("Error fetching YouTube video data:", error);
    return null;
  }
}

/**
 * Check if a URL is a valid YouTube URL
 */
export function isYouTubeUrl(url: string): boolean {
  return getYouTubeVideoId(url) !== null;
} 