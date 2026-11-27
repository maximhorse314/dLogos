import { normalizeCategorySlugs, categoryDomainOf } from "@/constants/categories";
import { renderableImage } from "@/lib/images/renderable";
import type { BrowsePodcast, BrowseSpeaker } from "@/lib/browse/types";
import type { ExploreNomination } from "@/lib/explore/types";

/**
 * Search rows (the podcast, profile and nomination search services) → the browse cards. A count
 * the search did not return is UNKNOWN, never 0 (`countsKnown: false`), and the card omits its
 * fact row. Pure: the browse search action and the for-guests speaker finder both map with it.
 */

function domainsOf(categories: string[]): string[] {
  return Array.from(new Set(categories.map((slug) => categoryDomainOf(slug)).filter((d): d is string => Boolean(d))));
}

export function podcastFromSearch(row: Record<string, unknown>): BrowsePodcast | null {
  const id = typeof row.id === "string" ? row.id : null;
  const name = typeof row.name === "string" ? row.name : null;
  const slug = typeof row.slug === "string" ? row.slug : null;
  if (!id || !name || !slug) return null;
  const categories = normalizeCategorySlugs(
    Array.isArray(row.categories) ? row.categories.filter((c): c is string => typeof c === "string") : [],
  );
  return {
    id,
    name,
    slug,
    image: renderableImage(typeof row.image_url === "string" ? row.image_url : null, "show"),
    nominations: 0,
    votes: 0,
    votes30d: 0,
    countsKnown: false,
    categories,
    domains: domainsOf(categories),
    href: `/podcasts/${slug}`,
  };
}

export function speakerFromSearch(row: Record<string, unknown>): BrowseSpeaker | null {
  const id = typeof row.id === "string" ? row.id : null;
  if (!id) return null;
  const first = typeof row.first_name === "string" ? row.first_name : "";
  const last = typeof row.last_name === "string" ? row.last_name : "";
  const username = typeof row.username === "string" ? row.username : "";
  const name = [first, last].filter(Boolean).join(" ").trim() || username;
  if (!name) return null;
  const slug = typeof row.slug === "string" ? row.slug : null;
  const handle = typeof row.x_handle === "string" ? row.x_handle.replace(/^@/, "").toLowerCase() : "";
  return {
    id,
    slug,
    xHandle: handle,
    name,
    image: renderableImage(typeof row.image_url === "string" ? row.image_url : null, "person"),
    votes: 0,
    votes7d: 0,
    followers: typeof row.x_follower_count === "number" ? row.x_follower_count : 0,
    countsKnown: false,
    categories: [],
    domains: [],
    // Profiles are addressed by slug (`/profiles/<slug>` resolves nothing else).
    href: slug ? `/profiles/${slug}` : "/speakers",
  };
}

export function nominationFromSearch(row: Record<string, unknown>): ExploreNomination | null {
  const podcastId = typeof row.podcast_id === "string" ? row.podcast_id : null;
  const podcastName = typeof row.podcast_name === "string" ? row.podcast_name : null;
  const guest = typeof row.speaker_name === "string" ? row.speaker_name : null;
  const href = typeof row.href === "string" ? row.href : null;
  if (!podcastId || !podcastName || !guest || !href) return null;
  const handle = typeof row.x_handle === "string" ? row.x_handle.replace(/^@/, "").toLowerCase() : "";
  const slug = typeof row.speaker_slug === "string" ? row.speaker_slug : "";
  return {
    id: `${podcastId}:${slug || handle || guest}`,
    podcastId,
    guest,
    guestImage: renderableImage(typeof row.speaker_image_url === "string" ? row.speaker_image_url : null, "person"),
    xHandle: handle,
    nomineeSlug: slug || null,
    podcast: podcastName,
    podcastSlug: typeof row.podcast_slug === "string" ? row.podcast_slug : "",
    podcastImage: renderableImage(typeof row.podcast_image_url === "string" ? row.podcast_image_url : null, "show"),
    votes: typeof row.signatures_count === "number" ? row.signatures_count : 0,
    votes7d: 0,
    tags: [],
    domains: [],
    href,
  };
}
