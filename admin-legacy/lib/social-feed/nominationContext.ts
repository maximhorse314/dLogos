import type { SupabaseClient } from "@supabase/supabase-js";
import { formatTwitterHandle, extractNameFromXHandle } from "@/utils/utils";
import { resolvePersonImage, resolveShowImage } from "@/lib/share-templates/shared/resolve";

/**
 * The campaign facts the social feed drafts from: the pair, its artwork and its
 * vote count. Images are already resolved and proxied the way the share-card
 * candidates expect (`lib/canvas-share/candidates/resolve.ts`), or null when
 * there is nothing usable, so a card draws initials rather than a stock image.
 */
export interface NominationContext {
  podcastSlug: string;
  /** Lowercase, no `@`. */
  xHandle: string;
  guestName: string;
  podcastName: string;
  guestImageUrl: string | null;
  podcastImageUrl: string | null;
  voteCount: number;
}

/**
 * Load a campaign's context by podcast slug + guest X handle. Returns null when
 * the podcast cannot be found. The rows read here are all public.
 */
export async function fetchNominationContext(
  supabase: SupabaseClient,
  podcastSlug: string,
  xHandle: string,
): Promise<NominationContext | null> {
  const cleanHandle = extractNameFromXHandle(xHandle);
  const formatted = formatTwitterHandle(xHandle);

  const [{ data: podcast }, { data: profile }] = await Promise.all([
    supabase.from("podcasts").select("id, slug, name, image_url").eq("slug", podcastSlug).single(),
    supabase.from("profiles").select("first_name, last_name, image_url").eq("x_handle", `@${cleanHandle}`).maybeSingle(),
  ]);

  if (!podcast) return null;

  const guestName = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ") || cleanHandle;

  const { data: nominations } = await supabase.rpc("get_podcast_nomination_votes", {
    p_podcast_id: podcast.id,
    p_x_handle: formatted,
    p_group_by_podcast: true,
    p_group_by_x_handle: true,
    p_group_by_voter: false,
    p_nominations_page: 1,
    p_nominations_per_page: 1,
    p_votes_page: 1,
    p_votes_per_page: 1,
    p_include_podcast: false,
    p_include_nominee: false,
    p_include_voter: false,
    p_include_votes: false,
    p_include_votes_podcast: false,
    p_include_votes_nominee: false,
    p_include_votes_voter: false,
    p_sort_votes_desc: true,
  });

  return {
    podcastSlug: podcast.slug,
    xHandle: cleanHandle,
    guestName,
    podcastName: podcast.name,
    guestImageUrl: resolvePersonImage(profile?.image_url),
    podcastImageUrl: resolveShowImage(podcast.image_url),
    voteCount: nominations?.[0]?.votes_count ?? 0,
  };
}
