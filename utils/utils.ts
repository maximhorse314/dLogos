import { twMerge } from "tailwind-merge";
import { clsx, type ClassValue } from "clsx";
import { Podcast, PodcastNomination } from "@/interfaces/podcast";
import type { 
  MediaItem, 
  PetitionSignature, 
  PetitionSpeaker, 
  PetitionSummary,
} from "@/interfaces/petition";
import type { PodcastMoment, PodcastEmbeddedMedia } from "@/interfaces/podcast";
import type { KOLMoment } from "@/interfaces/kol";
import type { MediaGridItem } from "@/types/media";
import type { Profile, UserIdentity } from "@/interfaces/petition";
import { NODE_TYPE_FAN, NODE_TYPE_KOL, NODE_TYPE_THRESHOLD } from "@/constants";
import { resolveProfileViewKind } from "@/lib/profile/viewOverride";
import { toPodcastHosts } from "@/lib/podcast/hosts";
import { bareHandle, isStaffEmail, toHandle } from "@/services/profiles/identity";

const WHITELISTED_EMAILS = [
  "example@domain.com",
  "@dlogos.xyz",
  "@jellylab.xyz"
];

const FLOAT_REGEX = /^-?\d+(?:[.,]\d*?)?$/;

export const formatAddress = (address: string, short = true) =>
  short
    ? `${address.slice(0, 6)}...${address.slice(-4)}`
    : `${address.slice(0, 16)}...${address.slice(-8)}`;

export const formatAddressShort = (address: string) =>
  `${address.slice(0, 2)}...${address.slice(-2)}`;

export const formatNumber = (num: number): string => {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
};

export const isFloat = (val: string) => {
  if (!FLOAT_REGEX.test(val)) return false;

  return isNaN(parseFloat(val)) ? false : true;
};

export const quadraticScore = (arr: number[]) => {
  let sum = 0;

  for (let i = 0; i < arr.length; i++) sum = sum + Math.pow(arr[i], 1/2);

  return Math.pow(sum, 2);
};

export const pluralize = (count: number, noun: string, suffix = "s") =>
  `${count} ${noun}${count !== 1 ? suffix : ""}`;

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Converts a Twitter avatar URL to its high-resolution version by removing '_normal'
 * 
 * Twitter provides profile images with '_normal' in the URL for thumbnails.
 * Removing this part gives us the full-resolution image.
 * 
 * @param url - The original Twitter avatar URL
 * @returns The high-resolution version of the URL
 */
export const getHighResTwitterAvatar = (url: string): string => {
  if (url && url.includes("_normal.")) {
    return url.replace("_normal.", ".");
  }
  return url;
};

/**
 * Text formatting utilities
 */

/**
 * Formats a name with capitalization of first letter
 * @param name - The name to format
 * @returns Formatted name with capitalized first letter
 */
export const formatName = (name: string): string => {
  if (!name) return "";
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/**
 * Formats a display name based on first and last name
 * @param firstName - The first name
 * @param lastName - The optional last name
 * @returns Formatted display name (First L. or First)
 */
export const formatDisplayName = (firstName?: string, lastName?: string): string => {
  if (!firstName) return "Anonymous";
  
  if (lastName) {
    return `${formatName(firstName)} ${lastName.charAt(0).toUpperCase()}.`;
  }
  
  return formatName(firstName);
}; 

/**
 * Formats a date input, handling Unix timestamps in seconds and various date formats
 * @param dateInput - The date to format (string, number, or undefined)
 * @returns Formatted date string or fallback text
 * 
 * @example
 * formatDate(1703123456) → "Dec 21, 2023" (Unix timestamp in seconds)
 * formatDate("2023-12-21") → "Dec 21, 2023" (ISO date string)
 * formatDate(undefined) → "Unknown date"
 * formatDate("invalid") → "Invalid date"
 */
export function formatDate(dateInput: string | number | undefined): string {
  if (!dateInput) return "Unknown date";
  
  let date: Date;
  
  // If it's a number (Unix timestamp in seconds), convert to milliseconds
  if (typeof dateInput === "number") {
    date = new Date(dateInput * 1000); // Convert seconds to milliseconds
  } else {
    // If it's a string, try to parse it
    date = new Date(dateInput);
  }
  
  // Check if the date is valid
  if (isNaN(date.getTime())) {
    console.error("Invalid date input:", dateInput, "type:", typeof dateInput);
    return "Invalid date";
  }
  
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short", 
    day: "numeric",
  });
}

// Function to extract tweet ID from a tweet URL
export const extractTweetId = (tweetUrl: string): string | null => {
  try {
    const regex = /status\/(\d+)/;
    const match = tweetUrl.match(regex);
    return match ? match[1] : null;
  } catch (error) {
    console.error("Error extracting tweet ID:", error);
    return null;
  }
};

// Function to extract username from a tweet URL
export const extractTweetUsername = (tweetUrl: string): string | null => {
  try {
    // This regex matches the username part of both twitter.com/username/status/... and x.com/username/status/...
    const regex = /(?:twitter\.com|x\.com)\/([^/]+)\/status/;
    const match = tweetUrl.match(regex);
    return match ? match[1] : null;
  } catch (error) {
    console.error("Error extracting username:", error);
    return null;
  }
};

/**
 * Checks if an email is in the whitelist
 */
export function isWhitelistedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  
  // Check for exact email match
  if (WHITELISTED_EMAILS.includes(email)) return true;
  
  // Check for domain match (emails ending with any whitelisted domain)
  return WHITELISTED_EMAILS.some(whitelisted => {
    // If entry starts with @, it's a domain whitelist
    if (whitelisted.startsWith("@")) {
      return email.endsWith(whitelisted);
    }
    return false;
  });
} 

/** The canonical `@lowercase` handle, or null. Same function as `toHandle` (services/profiles/identity.ts, X1); new code imports that. */
export const formatTwitterHandle = (handle?: string | null): string | null => toHandle(handle);

/** The bare lowercase handle (no `@`), `""` when missing. Same function as `bareHandle` (services/profiles/identity.ts, X1); new code imports that. */
export const normalizeXHandle = (handle?: string | null): string => bareHandle(handle);

/**
 * Validates if a given string is a valid Twitter handle
 * Rules:
 * - Must start with @
 * - Can only contain letters, numbers, and underscores
 * - Must be between 2 and 16 characters (including @)
 */
export function isValidTwitterHandle(handle?: string | null): boolean {
  if (!handle) return false;
  
  // Twitter handle regex: starts with @, followed by 1-15 characters 
  // (letters, numbers, or underscores)
  const twitterHandleRegex = /^@[a-zA-Z0-9_]{1,15}$/;
  
  return twitterHandleRegex.test(handle);
} 

/**
 * Creates a standardized filename for X/Twitter avatar images
 * @param xhandle - The user's xhandle to prefix the filename
 * @param twitterAvatarUrl - The complete Twitter/X avatar URL 
 * @returns A filename in format: xhandle_imageId_imageSuffix.ext
 * 
 * Example:
 * Input: "https://pbs.twimg.com/profile_images/1904697935515852800/2fOxQA5p.jpg"
 * Output: "user123_1904697935515852800_2fOxQA5p.jpg"
 */
export function createXAvatarFilename(xhandle: string | null, twitterAvatarUrl: string) {
  // Extract the image ID and suffix from the Twitter URL
  const matches = twitterAvatarUrl.match(/profile_images\/(\d+)\/([^.]+)/);
  // Extract extension (default to jpg if not found)
  const extMatch = twitterAvatarUrl.match(/\.([a-zA-Z0-9]+)$/);
  const extension = extMatch && extMatch[1] ? extMatch[1] : "jpg";
  
  // Handle null/undefined xhandle and ensure no @ symbol in filename
  const cleanHandle = xhandle ? xhandle.replace("@", "") : "anonymous";
  
  if (matches && matches.length === 3) {
    // matches[1] contains the numeric image ID (e.g., 1904697935515852800)
    const imageId = matches[1];
    // matches[2] contains the image suffix (e.g., 2fOxQA5p)
    const imageSuffix = matches[2];
    
    // Combine the parts into a standardized filename with extension
    return `${cleanHandle}_${imageId}_${imageSuffix}.${extension}`;
  }
  
  // Fallback name if URL doesn't match expected pattern
  return `${cleanHandle}_avatar.${extension}`;
}

/**
 * Transform database result to API response format for podcasts
 * @param dbPodcast - The database podcast object
 * @param includeVotes - Whether to include votes in top_nominees (default: false). When used with Array.map, ignores the index parameter.
 * @returns Podcast object formatted for API response
 */
export function transformDbToPodcast(dbPodcast: any, includeVotes?: boolean | number): Podcast {
  // Handle the case where Array.map passes index as second parameter
  // Only treat second parameter as includeVotes if it's explicitly a boolean
  const actualIncludeVotes = typeof includeVotes === "boolean" ? includeVotes : false;
  // Validate that we have the required data
  if (!dbPodcast) {
    throw new Error("Database podcast object is required");
  }

  // Destructure with default values for better readability
  const {
    id,
    name,
    slug,
    description,
    categories = [],
    tags = [],
    image_url,
    seo_image_url,
    total_episodes_count = 0,
    itunes_id = null,
    created_at = null,
    updated_at = null,
    website_url = null,
    author = {},
    source = "external",
    top_nominees = [],
    followers_count = 0,
    nominations_count = 0,
    votes_count = 0,
    nomination_comments_count = 0,
    vote_comments_count = 0,
    feed_last_updated_time = null,
    link = null,
    last_http_status = null,
    is_dead = false,
    content_type = null,
    feed_url = null,
    original_feed_url = null,
    owner = {},
    newest_episode_pub_at = null,
    language = "en",
    oldest_episode_pub_at = null,
    pi_popularity_score = 0,
    pi_priority_score = -1,
    pi_update_frequency = 0,
    pi_chash = null,
    host = null,
    hosts,
    social_links = [],
    hero_title = null,
    hero_description = null,
    page_config = null,
  } = dbPodcast;

  // Validate required fields
  if (!id || !name) {
    throw new Error("Required podcast fields (id, name) are missing");
  }

  return {
    id,
    name,
    slug,
    description,
    categories,
    tags,
    image_url,
    seo_image_url,
    total_episodes_count,
    itunes_id,
    created_at,
    updated_at,
    website_url,
    source,
    author: author && (author.name || author.email) ? {
      ...(author.name && { name: author.name }),
      ...(author.email && { email: author.email }),
    } : null,
    top_nominees: top_nominees?.map((nomination: any) => {
      const { nominee_profile, nominator_profile, votes, ...rest } = nomination;
      const transformedNomination: PodcastNomination = {
        ...rest,
        nominee: nominee_profile as UserIdentity,
        nominator: nominator_profile as UserIdentity,
        ...(actualIncludeVotes && {
          votes: (votes ?? []).map((vote: any) => {
            const { voter_profile, ...voteWithoutVoterProfile } = vote;
            return {
              ...voteWithoutVoterProfile,
              voter: voter_profile as UserIdentity
            };
          })
        }),
      };

      return transformedNomination;
    }),
    followers_count,
    nominations_count,
    votes_count,
    nomination_comments_count,
    vote_comments_count,
    feed_last_updated_time,
    link,
    last_http_status,
    is_dead,
    content_type,
    feed_url,
    original_feed_url,
    owner: owner && (owner.name || owner.email) ? {
      ...(owner.name && { name: owner.name }),
      ...(owner.email && { email: owner.email }),
    } : null,
    newest_episode_pub_at,
    language,
    oldest_episode_pub_at,
    pi_popularity_score,
    pi_priority_score,
    pi_update_frequency,
    pi_chash,
    host,
    ...(hosts !== undefined && { hosts: toPodcastHosts(hosts) }),
    social_links,
    hero_title,
    hero_description,
    page_config,
  };
}

/**
 * Generates a display name from first name, last name, and X handle
 * Falls back through the available options in order of preference
 */
export function generateDisplayName(user?: UserIdentity): string {
  // If user is not provided, return default
  if (!user) {
    return "Unknown";
  }

  // Admin-set display-name override (primarily speaker profiles). Takes
  // precedence so the custom title shows consistently on the page heading,
  // SEO/OG title, and the default share image — all of which derive from here.
  if (user.custom_title && user.custom_title.trim()) {
    return user.custom_title.trim();
  }

  // If both first and last name exist, combine them
  if (user.first_name && user.last_name) {
    return `${user.first_name} ${user.last_name}`.trim();
  }
  
  // If only one name exists, use it
  if (user.first_name) {
    return user.first_name;
  }
  
  if (user.last_name) {
    return user.last_name;
  }
  
  // Fall back to username
  if (user.username) {
    return user.username;
  }
  
  // Fall back to extracting name from X handle
  if (user.x_handle) {
    return extractNameFromXHandle(user.x_handle);
  }
  
  // Fall back to email (extract username part before @)
  if (user.email) {
    return user.email.split("@")[0];
  }
  
  return "Unknown";
}

/**
 * Extracts a name from an X handle by removing the @ symbol
 */
export function extractNameFromXHandle(handle?: string | null): string {
  return handle?.replace("@", "") || "Unknown";
}

/**
 * Gets the public URL for a file in Supabase storage
 * @param fileName - The name of the file in storage
 * @param bucket - The storage bucket name (defaults to 'avatars')
 * @returns The full public URL to access the file
 * 
 * Example:
 * Input: "man.png"
 * Output: "https://mcrjxtklxvkqdxzqymxe.supabase.co/storage/v1/object/public/avatars//man.png"
 */
export function getPublicFileUrl(fileName?: string | null, bucket: string = "avatars"): string | null {
  // Return null for empty/null filenames
  if (!fileName || fileName.trim() === "") {
    return null;
  }
  
  // Get the Supabase URL from environment variables
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  
  if (!supabaseUrl) {
    console.warn("NEXT_PUBLIC_SUPABASE_URL environment variable is not set");
    return null;
  }
  
  // Construct the public URL following Supabase storage format
  return `${supabaseUrl}/storage/v1/object/public/${bucket}//${fileName.trim()}`;
}

/**
 * Gets the avatar image URL, handling both full URLs and filenames
 * @param imageUrl - The image URL or filename
 * @param bucket - The storage bucket name (defaults to 'avatars')
 * @returns The full URL for the avatar image
 * 
 * Example:
 * Input: "https://example.com/avatar.jpg" -> Output: "https://example.com/avatar.jpg"
 * Input: "avatar.png" -> Output: "https://mcrjxtklxvkqdxzqymxe.supabase.co/storage/v1/object/public/avatars//avatar.png"
 */
export function getAvatarImageUrl(imageUrl?: string | null, bucket: string = "avatars"): string | null {
  // Return null for empty/null inputs
  if (!imageUrl || imageUrl.trim() === "") {
    return null;
  }
  
  // If the string contains "https", return it as-is (it's already a full URL)
  if (imageUrl.includes("https")) {
    return imageUrl;
  }

  // A root-relative path is a file this site serves (public/), never a storage name:
  // the bucket URL built from it is always a 400.
  if (imageUrl.trim().startsWith("/")) {
    return imageUrl.trim();
  }

  // Otherwise, treat it as a filename and get the public URL
  return getPublicFileUrl(imageUrl, bucket);
}

/**
 * Builds the nomination SEO image URL from podcast slug and x handle
 * @param podcastSlug - The podcast slug
 * @param xHandle - The X (Twitter) handle (with or without @)
 * @param extension - The file extension (defaults to 'jpg')
 * @returns The full URL to the nomination SEO image
 * 
 * Example:
 * Input: "the-joe-rogan-experience", "@elonmusk" -> 
 * Output: "https://nlwezarmekvpiyifvudk.supabase.co/storage/v1/object/public/seo-images/nominations/elonmusk_the-joe-rogan-experience.jpg"
 */
export function getNominationSeoImageUrl(
  podcastSlug?: string | null,
  xHandle?: string | null,
  extension: string = "jpg"
): string | null {
  // Return null if required parameters are missing
  if (!podcastSlug || !xHandle) {
    return null;
  }

  // Get the Supabase URL from environment variables
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  
  if (!supabaseUrl) {
    console.warn("NEXT_PUBLIC_SUPABASE_URL environment variable is not set");
    return null;
  }

  // Remove @ symbol from x handle if present
  const cleanHandle = extractNameFromXHandle(xHandle);
  
  // Build filename: {x_handle}_{podcast_slug}.{extension}
  const fileName = `${cleanHandle}_${podcastSlug}.${extension}`;
  
  // Construct the public URL
  return `${supabaseUrl}/storage/v1/object/public/seo-images/nominations/${fileName}`;
}

/**
 * The first CHARACTER of a string, not its first UTF-16 code unit. `"🇪🇹x".charAt(0)` and
 * `s[0]` return half a surrogate pair, which the server serializes as "" and the browser as
 * "�": a hydration mismatch on every avatar whose name starts with an emoji.
 */
export function firstChar(value: string | null | undefined): string {
  if (!value) return "";
  const first = value.codePointAt(0);
  return first === undefined ? "" : String.fromCodePoint(first);
}

// Utility function to get initials from a name
export const getInitials = (name: string): string => {
  if (!name?.trim()) return "?";
  
  const words = name.trim().split(/\s+/).filter(word => word.length > 0);
  
  if (words.length === 0) return "?";
  if (words.length === 1) return firstChar(words[0]).toUpperCase();
  
  return (firstChar(words[0]) + firstChar(words[words.length - 1])).toUpperCase();
};

// Utility function to truncate bio text
export const truncateBio = (bio: string, maxLength: number = 25): string => {
  if (!bio || bio.length <= maxLength) {
    return bio;
  }
  
  // Truncate and add ellipsis
  return bio.substring(0, maxLength).trim() + "...";
};

/**
 * Extracts the media type from a given URL string.
 *
 * Determines if the URL corresponds to a known media platform (YouTube, Twitter, TikTok, Instagram)
 * or a direct media file (audio or video) based on its pattern or file extension.
 *
 * @param url - The URL string to analyze.
 * @returns The detected media type as one of:
 *   - "youtube" for YouTube links
 *   - "twitter" for Twitter (X) status links
 *   - "tiktok" for TikTok video links
 *   - "instagram" for Instagram post, reel, or TV links
 *   - "audio" for direct audio file links (mp3, wav, ogg, m4a)
 *   - "video" for direct video file links (mp4, webm, mov, avi, mkv)
 *   - `undefined` if the URL does not match any known media type
 */
export function extractMediaType(
  url: string
):
  | "youtube"
  | "twitter"
  | "tiktok"
  | "instagram"
  | "reddit"
  | "facebook"
  | "video"
  | "audio"
  | undefined {
  if (!url) return undefined;
  const ytRegex = /(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)/i;
  const twitterRegex =
    /^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/[^\/]+\/status(?:es)?\/\d+(?:[?#]|$)/i;
  const tiktokRegex = /tiktok\.com\/@[^/]+\/video\/\d+/i;
  const instagramRegex = /instagram\.com\/(?:[^/?#]+\/)?(p|reel|tv)\//i;
  const redditRegex = /(?:reddit\.com|redd\.it)\//i;
  // Facebook: posts, photos, videos, watch, reels, share links, fb.watch/fb.com short links.
  // The fb-post plugin accepts all of these.
  const facebookRegex = /(?:^|[./])(?:facebook\.com|fb\.com|fb\.watch)\//i;
  const audioExtensions = /\.(mp3|wav|ogg|m4a)$/i;
  const videoExtensions = /\.(mp4|webm|mov|avi|mkv)$/i;

  if (ytRegex.test(url)) return "youtube";
  if (twitterRegex.test(url)) return "twitter";
  if (tiktokRegex.test(url)) return "tiktok";
  if (instagramRegex.test(url)) return "instagram";
  if (redditRegex.test(url)) return "reddit";
  if (facebookRegex.test(url)) return "facebook";
  if (audioExtensions.test(url)) return "audio";
  if (videoExtensions.test(url)) return "video";
  return undefined;
}

/**
 * Type guard to determine if the given item is a `MediaItem`.
 *
 * Checks if the `type` property of the item is a string and matches one of the supported media types:
 * "youtube", "twitter", "video", "audio", "tiktok", or "instagram".
 *
 * @param item - The item to check
 * @returns `true` if the item is a `MediaItem`, otherwise `false`.
 */
export function isMediaItem(item: MediaGridItem): item is MediaItem {
  return (
    typeof (item as MediaItem).type === "string" &&
    [
      "youtube",
      "twitter",
      "video",
      "audio",
      "tiktok",
      "instagram",
      "reddit",
      "facebook",
    ].includes((item as MediaItem).type)
  );
}

/**
 * Type guard to determine if the given item is a `PodcastMoment`.
 *
 * Checks for unique properties: `podcast_id` and `fan_id` (both must be present).
 * This distinguishes it from other moment types that also have `status`.
 *
 * @param item - The item to check
 * @returns `true` if the item is a `PodcastMoment`, otherwise `false`.
 */
export function isPodcastMoment(item: MediaGridItem): item is PodcastMoment {
  return (
    "podcast_id" in item &&
    "fan_id" in item &&
    typeof (item as PodcastMoment).podcast_id === "string" &&
    typeof (item as PodcastMoment).fan_id === "string"
  );
}

/**
 * Type guard function to determine if an item is a KOLMoment
 * 
 * Checks for unique properties: `x_handle` and `fan_id` (both must be present).
 * This distinguishes it from other moment types.
 *
 * @param item - The item to check
 * @returns `true` if the item is a `KOLMoment`, otherwise `false`.
 */
export function isKOLMoment(item: MediaGridItem): item is KOLMoment {
  return (
    "x_handle" in item &&
    "fan_id" in item &&
    typeof (item as KOLMoment).x_handle === "string" &&
    typeof (item as KOLMoment).fan_id === "string"
  );
}

/**
 * Type guard function to determine if an item is a PodcastEmbeddedMedia
 * 
 * This distinguishes it from other moment types that also have `status` and `asset_url`.
 *
 * @param item - The item to check
 * @returns `true` if the item is a `PodcastEmbeddedMedia`, otherwise `false`.
 */
export function isNominationMedia(item: MediaGridItem): item is PodcastEmbeddedMedia {
  return (
    item !== null &&
    item !== undefined &&
    "podcast_id" in item &&
    "x_handle" in item &&
    typeof (item as PodcastEmbeddedMedia).podcast_id === "string" &&
    typeof (item as PodcastEmbeddedMedia).x_handle === "string"
  );
}

/** Up-to-two-letter initials for avatar fallbacks: "Maya Chen" → "MC", "maya" → "M". */
export function initialsFromName(name: string | null | undefined): string {
  return (
    (name ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => firstChar(w).toUpperCase())
      .join("") || "?"
  );
}

/**
 * Compact count for stat strips: 489 → "489", 315000 → "315K", 1110044 → "1.1M".
 */
export function formatCount(n: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
}

/**
 * Formats a number as currency in USD format
 * @param amount - The amount to format
 * @returns Formatted currency string (e.g., "$75,000")
 */
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Determines the node type based on follower count
 * @param followerCount - The number of followers (e.g., x_follower_count)
 * @param threshold - The threshold for determining KOL vs fan (defaults to 10,000)
 * @returns "kol" if follower count >= threshold, "fan" otherwise
 */
export function determineNodeType(followerCount?: number | null, threshold: number = NODE_TYPE_THRESHOLD): "kol" | "fan" {
  // Default to 0 if followerCount is null/undefined
  const count = followerCount || 0;
  return count >= threshold ? NODE_TYPE_KOL : NODE_TYPE_FAN;
}

/**
 * Type guard function to determine if a profile is a Fan profile. Honours an
 * admin's page_config.view_override before falling back to node_type — see
 * lib/profile/viewOverride.ts, the single place this decision is made.
 * @param profile - The profile object to check
 * @returns true if this profile should render the fan view
 */
export function isFanProfile(profile: Profile): boolean {
  return resolveProfileViewKind(profile) === NODE_TYPE_FAN;
}

/**
 * Type guard function to determine if a profile is a KOL (Key Opinion Leader)
 * profile. Honours an admin's page_config.view_override before falling back
 * to node_type — see lib/profile/viewOverride.ts.
 * @param profile - The profile object to check
 * @returns true if this profile should render the speaker view
 */
export function isKOLProfile(profile: Profile): boolean {
  return resolveProfileViewKind(profile) === NODE_TYPE_KOL;
}

/**
 * Formats numbers to compact abbreviated form with K, M, B suffixes
 * @param num - The number to format
 * @returns Formatted string with abbreviated suffixes
 * 
 * @example
 * formatCompactNumber(999) → "999"
 * formatCompactNumber(4200) → "4.2K"
 * formatCompactNumber(5000) → "5K"
 * formatCompactNumber(1500000) → "1.5M"
 * formatCompactNumber(2000000) → "2M"
 * formatCompactNumber(2100000000) → "2.1B"
 */
export function formatCompactNumber(num: number): string {
  if (num < 1000) {
    return num.toString();
  }
  
  if (num < 1000000) {
    // Format as K (thousands)
    const thousands = num / 1000;
    return thousands % 1 === 0 ? `${thousands}K` : `${thousands.toFixed(1)}K`;
  }
  
  if (num < 1000000000) {
    // Format as M (millions)
    const millions = num / 1000000;
    return millions % 1 === 0 ? `${millions}M` : `${millions.toFixed(1)}M`;
  }
  
  // Format as B (billions)
  const billions = num / 1000000000;
  return billions % 1 === 0 ? `${billions}B` : `${billions.toFixed(1)}B`;
}

// Helper function to convert PetitionSignature to PetitionSummary
export const sigToPetitionSummary = (sig: PetitionSignature): PetitionSummary => ({
  id: sig.petition_id || "",
  slug: sig.petition_slug || "",
  title: sig.petition_title || "Untitled Petition",
  hook: sig.petition_hook || "",
  image_url: sig.petition_image_url || "",
  signed_at: sig.created_at || "",
});

// Helper function to convert PetitionSpeaker to PetitionSummary
export const speakerToPetitionSummary = (speaker: PetitionSpeaker): PetitionSummary => ({
  id: speaker.petition_id || "",
  slug: speaker.petition_slug || "",
  title: speaker.petition_title || "Untitled Petition",
  hook: speaker.petition_hook || "",
  image_url: speaker.petition_image_url || "",
  created_at: speaker.created_at || "",
});

/**
 * Generates a profile URL based on available identifiers
 * Prioritizes username over x_handle for URL generation
 *
 * Uses /profiles/ prefix so Next.js client-side router recognises the
 * destination as the same [username] dynamic route, enabling instant
 * client-side transitions instead of full-page reloads.
 * (Vanity URLs like /johndoe still work for external links via the
 * next.config.js rewrite, but must NOT be used for internal <Link> hrefs.)
 *
 * @param profile - Profile object containing username and/or x_handle (optional)
 * @returns Profile URL string or null if no valid identifier exists
 *
 * @example
 * generateProfileUrl({ username: "johndoe" }) → "/johndoe"
 * generateProfileUrl({ x_handle: "@janedoe" }) → "/janedoe"
 * generateProfileUrl({ username: "john", x_handle: "@jane" }) → "/profiles/john" (username takes priority)
 * generateProfileUrl({}) → null
 * generateProfileUrl(undefined) → null
 */
export function generateProfileUrl(profile?: UserIdentity): string | null {
  if (!profile) return null;

  // remove @ symbol and trim
  const cleanIdentifier = (identifier?: string) =>
    identifier?.trim().replace("@", "") || null;

  // Priority 1: username (xHandles with '@' are used as usernames for reserved profiles)
  const username = cleanIdentifier(profile.username);
  if (username) return `/${username}`;

  // Priority 2: x_handle
  const xHandle = cleanIdentifier(profile.x_handle);
  if (xHandle) return `/${xHandle}`;

  return null;
}
/**
 * Generates a podcast URL
 * 
 * @param podcastSlug - The podcast slug/identifier in "the-joe-rogan-experience" format (optional)
 * @returns Podcast URL string, or null if validation fails
 * 
 * @example
 * generatePodcastUrl("the-joe-rogan-experience") → "/podcasts/the-joe-rogan-experience"
 * generatePodcastUrl("") → "/podcasts"
 * generatePodcastUrl(undefined) → "/podcasts"
 * generatePodcastUrl("Invalid Slug") → null
 */
export function generatePodcastUrl(podcastSlug?: string): string | null {
  try {
    // If no slug provided, return base podcasts URL
    if (!podcastSlug || podcastSlug.trim() === "") {
      return "/podcasts";
    }
    
    // Validate podcastSlug format
    // Kebab-case format: lowercase letters, numbers, and hyphens only
    const kebabCaseRegex = /^[a-z0-9]+(-[a-z0-9]+)*$/;
    if (!kebabCaseRegex.test(podcastSlug)) {
      return null;
    }
    
    return `/podcasts/${podcastSlug}`;
  } catch (error) {
    // Return null for any unexpected errors
    return null;
  }
}

/**
 * Generates a podcast guest URL for a nomination
 * 
 * @param podcastSlug - The podcast slug/identifier in "the-joe-rogan-experience" format (optional)
 * @param xHandle - The X (Twitter) handle in "@elonmusk" format (optional)
 * @returns Guest URL string for the podcast nomination, or null if validation fails
 * 
 * @example
 * generatePodGuestUrl("the-joe-rogan-experience", "@elonmusk") → "/podcasts/the-joe-rogan-experience/guests/elonmusk"
 * generatePodGuestUrl("the-joe-rogan-experience", "don-lemon-52dde4") → "/podcasts/the-joe-rogan-experience/guests/don-lemon-52dde4"
 * generatePodGuestUrl(undefined, "@sama") → "/podcasts//guests/sama"
 * generatePodGuestUrl("my-podcast", undefined) → "/podcasts/my-podcast/guests/Unknown"
 * generatePodGuestUrl() → "/podcasts//guests/Unknown"
 * generatePodGuestUrl("Invalid Slug", "@user") → null
 * generatePodGuestUrl("valid-slug", "@invalid handle") → null
 */
export function generatePodGuestUrl(podcastSlug?: string, guestIdentifier?: string): string | null {
  try {
    // Kebab-case format: lowercase letters, numbers, and hyphens only
    const kebabCaseRegex = /^[a-z0-9]+(-[a-z0-9]+)*$/;

    // Validate podcastSlug format if provided
    if (podcastSlug !== undefined && podcastSlug !== "") {
      if (!kebabCaseRegex.test(podcastSlug)) {
        return null;
      }
    }

    // The guest segment is slug-or-handle (guest pages resolve both; slug is
    // canonical). X-less nominees only have a slug.
    if (guestIdentifier !== undefined && guestIdentifier !== "") {
      const isSlug = !guestIdentifier.startsWith("@") && kebabCaseRegex.test(guestIdentifier);
      if (isSlug) {
        return `/podcasts/${podcastSlug || ""}/guests/${guestIdentifier}`;
      }
      if (!guestIdentifier.startsWith("@")) {
        return null;
      }
      // Additional validation: ensure it's a valid Twitter handle format
      if (!isValidTwitterHandle(guestIdentifier)) {
        return null;
      }
    }

    return `/podcasts/${podcastSlug || ""}/guests/${extractNameFromXHandle(guestIdentifier)}`;
  } catch (error) {
    // Return null for any unexpected errors
    return null;
  }
}

/**
 * Slug-first guest URL. Guest routes are canonical on profiles.slug
 * (handle URLs 308-redirect); the handle branch survives for legacy
 * callers whose data doesn't carry a slug yet.
 */
export function generateGuestPath(
  podcastSlug: string,
  guest: { slug?: string | null; x_handle?: string | null },
): string | null {
  if (guest.slug) return `/podcasts/${podcastSlug}/guests/${guest.slug}`;
  if (guest.x_handle) return generatePodGuestUrl(podcastSlug, guest.x_handle);
  return null;
}

/* Formats a timestamp to relative time with "ago" suffix (e.g., "2 d ago", "3 mos ago", "1y+ ago")
 * @param timestamp - ISO timestamp string
 * @returns Formatted relative time string with "ago" suffix
 * 
 * @example
 * formatRelativeTime("2023-12-20T10:00:00Z") → "2 d ago" (if today is Dec 22)
 * formatRelativeTime("2023-10-15T10:00:00Z") → "2 mos ago" (if today is Dec 22)
 * formatRelativeTime("2022-12-22T10:00:00Z") → "1y+ ago" (if today is Dec 22, 2023)
 */
export function formatRelativeTime(timestamp: string, at: Date | number = new Date()): string {
  if (!timestamp) return "Unknown";
  
  const now = new Date(at);
  const date = new Date(timestamp);
  
  // Check if the date is valid
  if (isNaN(date.getTime())) {
    return "Invalid date";
  }
  
  const diffInMs = now.getTime() - date.getTime();
  
  // If the timestamp is in the future, return "Just now"
  if (diffInMs < 0) {
    return "Just now";
  }
  
  const diffInMinutes = Math.floor(diffInMs / (1000 * 60));
  const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
  const diffInDays = Math.floor(diffInMs / (1000 * 60 * 60 * 24));
  
  // Less than 1 hour
  if (diffInMinutes < 60) {
    if (diffInMinutes < 1) return "Just now";
    return diffInMinutes === 1 ? "1 min ago" : `${diffInMinutes} min ago`;
  }
  
  // Less than 1 day
  if (diffInHours < 24) {
    return diffInHours === 1 ? "1h ago" : `${diffInHours}h ago`;
  }
  
  // Less than 30 days
  if (diffInDays < 30) {
    if (diffInDays === 0) return "Today";
    return diffInDays === 1 ? "1d ago" : `${diffInDays}d ago`;
  }
  
  // Calculate months more accurately
  const yearsDiff = now.getFullYear() - date.getFullYear();
  const monthsDiff = now.getMonth() - date.getMonth();
  const totalMonths = yearsDiff * 12 + monthsDiff;
  
  // Less than 12 months
  if (totalMonths < 12) {
    return totalMonths === 1 ? "1mo ago" : `${totalMonths}mos ago`;
  }
  
  // 1 year or more
  return "1y+ ago";
}

/** Does this address have dLogos admin privileges? Same function as `isStaffEmail` (services/profiles/identity.ts); new code imports that. */
export const isDLogosEmail = (email: string | null | undefined): boolean => isStaffEmail(email);

/**
 * Sanitizes an object for JSON serialization by replacing undefined values with null
 * This is necessary for Next.js getStaticProps and getServerSideProps which cannot serialize undefined
 * 
 * @param obj - The object to sanitize
 * @returns A new object with all undefined values replaced with null
 * 
 * @example
 * sanitizeForSerialization({ name: "John", age: undefined }) → { name: "John", age: null }
 * sanitizeForSerialization({ podcast: { title: "My Podcast", seo_image_url: undefined } }) 
 *   → { podcast: { title: "My Podcast", seo_image_url: null } }
 */
export function sanitizeForSerialization(obj: any): any {
  return JSON.parse(JSON.stringify(obj, (key, value) =>
    value === undefined ? null : value
  ));
}

/**
 * Converts a full display name to an abbreviated form when it exceeds maxLength.
 * "Norman Finkelstein" (18 chars) → "N. Finkelstein" (14 chars)
 * "Glenn Greenwald"   (15 chars) → "Glenn Greenwald" (unchanged at threshold 16)
 */
export function abbreviateFullName(name: string, maxLength = 16): string {
  if (name.length <= maxLength) return name;
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name.slice(0, maxLength - 1) + "…";
  const firstInitial = `${parts[0][0]}.`;
  const rest = parts.slice(1).join(" ");
  const candidate = `${firstInitial} ${rest}`;
  return candidate.length <= maxLength ? candidate : candidate.slice(0, maxLength - 1) + "…";
}
