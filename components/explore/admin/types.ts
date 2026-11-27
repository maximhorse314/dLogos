import type { FeaturedNomination } from "@/hooks/useExploreFeaturedNominations";

export const MAX_FEATURED_SLOTS = 16;

export function nominationDedupeKey(n: { x_handle: string; top_podcast_id: string }): string {
  return `${n.x_handle.toLowerCase().replace(/^@/, "")}::${n.top_podcast_id}`;
}

export interface FeaturedDraftItem {
  position: number;
  podcast_id: string;
  x_handle: string;
  // Optional display data filled in from picker results so the editor can render a card
  // without waiting for a backend roundtrip.
  nominee_display_name?: string;
  nominee_image_url?: string | null;
  podcast_name?: string;
  podcast_image_url?: string | null;
}

export function toDraftFromServer(n: FeaturedNomination): FeaturedDraftItem {
  const first = n.nominee?.first_name || "";
  const last = n.nominee?.last_name || "";
  const displayName = [first, last].filter(Boolean).join(" ") || n.x_handle;
  return {
    position: n.position,
    podcast_id: n.top_podcast_id,
    x_handle: n.x_handle,
    nominee_display_name: displayName,
    nominee_image_url: n.nominee?.image_url ?? null,
    podcast_name: n.podcast?.name,
    podcast_image_url: n.podcast?.image_url ?? null,
  };
}
