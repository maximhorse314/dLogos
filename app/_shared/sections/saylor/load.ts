import { cache } from "react";
import { callService } from "@/lib/services/callService";
import { getNominationCounts } from "@/services/nominations";
import { getPodcastGate } from "@/services/podcasts";
import { timedQuery } from "../../lib/timing";
import { imageUrlOr } from "@/lib/images/renderable";
import { rethrowNextErrors } from "../../lib/loaderUtils";

/** The podcast the featured-nomination card is about (JRE). */
export const SAYLOR_SPOTLIGHT_PODCAST_SLUG = "the-joe-rogan-experience-684639a4";

/** The person the card is about: the profile whose page shows it, by id (CLAUDE.md §3 rule 17). */
export interface SaylorSpotlightNominee {
  id: string;
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
  slug: string | null;
}

export interface SaylorSpotlight {
  /** Null when the count's read failed: the card leaves the number out rather than show a wrong one. */
  votes: number | null;
  nominee: Omit<SaylorSpotlightNominee, "id"> | null;
}

export interface SaylorSpotlightPodcast {
  id: string;
  slug: string;
  name: string;
  image_url: string | null;
}

/**
 * The featured-nomination card's reads (`SaylorHeroCard`), as `GET /api/v2/explore/spotlight`
 * made them: the person's signature count on the podcast (`services/nominations`
 * `getNominationCounts`, every signature, as the nomination page counts it), and the person.
 * `logPage` / `logKey` name the calling route's timing lines.
 */
export const loadSaylorSpotlight = cache(
  async (podcastId: string, nominee: SaylorSpotlightNominee, logPage: string, logKey: string): Promise<SaylorSpotlight> => {
    const { id, ...shown } = nominee;
    try {
      const { data } = await timedQuery("saylor:votes", callService(getNominationCounts, { podcastId, nomineeProfileId: id }), { page: logPage, key: logKey });
      return { votes: data.signatureCount, nominee: shown };
    } catch (error) {
      rethrowNextErrors(error);
      // Reported by `callService`; the card leaves the number out.
      return { votes: null, nominee: shown };
    }
  },
);

/**
 * The card for a page that is not the show's own (the person's profile): the show row first
 * (`services/podcasts` `getPodcastGate`), then the spotlight. Null when the show can't be read —
 * the card is then not drawn.
 */
export const loadSaylorSpotlightOnShow = cache(
  async (nominee: SaylorSpotlightNominee, logPage: string, logKey: string): Promise<{ podcast: SaylorSpotlightPodcast; spotlight: SaylorSpotlight } | null> => {
    try {
      const { data: gate } = await timedQuery("saylor:podcast", callService(getPodcastGate, { slug: SAYLOR_SPOTLIGHT_PODCAST_SLUG }), { page: logPage, key: logKey });
      if (!gate) return null;
      // The card draws `image_url` as is: through the proxy here, as the podcast page's gate does.
      const podcast = { id: gate.id, slug: gate.slug, name: gate.name, image_url: gate.image_url ? imageUrlOr(gate.image_url, "") || null : null };
      return { podcast, spotlight: await loadSaylorSpotlight(podcast.id, nominee, logPage, logKey) };
    } catch (error) {
      rethrowNextErrors(error);
      // Reported by `callService`; the card is not drawn.
      return null;
    }
  },
);
