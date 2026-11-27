/**
 * The data /for-guests renders. Every image is render-ready (`renderableImage`), so no component
 * resolves a raw URL.
 */

/** A real show for the hero's orbit, weighted by how many fan votes it holds. */
export interface HeroShow {
  name: string;
  initials: string;
  /** Artwork that answered a HEAD check when the page was built. */
  image: string;
  /** 0..1, the show's all-time votes against the most-voted show in the set. */
  weight: number;
}

/** A question fans filed for a nomination, with its upvotes. */
export interface LiveQuestion {
  id: string;
  text: string;
  votes: number;
}

/** A fan who voted in public and has a photo that still loads. */
export interface FanFace {
  name: string;
  image: string;
}

/** One show on the live speaker's page: a real nomination of that person. */
export interface LiveShow {
  id: string;
  name: string;
  initials: string;
  image: string | null;
  votes: number;
  /** The nomination page. */
  href: string;
  questions: LiveQuestion[];
  /** Questions filed for this nomination in total (the list shows the top few). */
  questionTotal: number;
  /** The latest public voters on this nomination with live photos. */
  fans: FanFace[];
}

/** A real speaker page, read live: the "Your page" preview. */
export interface LiveSpeaker {
  name: string;
  initials: string;
  slug: string;
  image: string | null;
  totalVotes: number;
  showCount: number;
  fanCount: number;
  shows: LiveShow[];
}

/** A search result's fan activity, read on demand. */
export interface SpeakerFacts {
  votes: number;
  shows: number;
}

/** One "Find your page" result: the person, and their fan activity when it could be read. */
export interface SpeakerHit {
  id: string;
  name: string;
  slug: string;
  handle: string;
  image: string | null;
  facts: SpeakerFacts | null;
}
