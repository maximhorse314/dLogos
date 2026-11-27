import type { ListedShowSpeaker, RankedPodcast, RankedSpeaker } from "@/services/discovery";
import type { Podcast } from "@/interfaces/podcast";
import type { KOL } from "@/interfaces/kol";

/**
 * The discovery rankings in the legacy `Podcast` / `KOL` card shapes the pickers still render (the
 * onboarding grids, the profile's add-a-favorite dialogs). Projections only.
 */

export const toPodcastCard = (p: RankedPodcast): Podcast => ({
  id: p.id,
  name: p.name,
  slug: p.slug,
  image_url: p.imageUrl ?? undefined,
  categories: p.categories,
  votes_count: p.votes,
  nominations_count: p.nominations,
});

export const toKolCard = (s: RankedSpeaker): KOL => ({
  id: s.id,
  slug: s.slug ?? undefined,
  x_handle: s.xHandle ? `@${s.xHandle}` : undefined,
  first_name: s.name,
  image_url: s.imageUrl ?? undefined,
  x_follower_count: s.followers,
  categories: s.categories,
  votes_count: s.votes,
  podcasts_count: s.podcasts,
});

/** A speaker nominated on the fan's picked shows, as the onboarding card: their votes on every show, as every card counts. */
export const toShowSpeakerCard = (s: ListedShowSpeaker): KOL => ({
  id: s.person.id,
  slug: s.person.slug ?? undefined,
  x_handle: s.person.xHandle ? `@${s.person.xHandle}` : undefined,
  first_name: s.person.name,
  image_url: s.person.imageUrl ?? undefined,
  votes_count: s.totalVotes,
});
