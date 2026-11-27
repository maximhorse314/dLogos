/**
 * The marketing pages' showcase reads (/about-us, /for-hosts, /for-guests, /sponsors,
 * /for-beneficiaries): real fans, their words and a few totals. Every person here passed the fan
 * rule (`isShowcaseFan`): a name, not staff, not the house account.
 */

/** A fan who voted in public. `imageUrl` is the stored photo (raw); the page resolves and checks it. */
export interface ShowcaseFan {
  id: string;
  firstName: string;
  lastName: string;
  username: string;
  /** "First Last", else the username. */
  name: string;
  imageUrl: string | null;
}

/** `${podcastId}:${nomineeProfileId}` names a nomination in these reads. */
export interface ShowcaseNominationKey {
  podcastId: string;
  nomineeProfileId: string;
}

/** A question with its upvotes (podcasters' asks). */
export interface ShowcaseQuestion {
  title: string;
  votes: number;
}

/** A topic or question filed on a (show, guest handle) pair, by a fan. */
export interface ShowcasePairTopic {
  podcastId: string;
  /** Bare, lowercase. */
  handle: string;
  type: "question" | "statement";
  title: string;
  votes: number;
}

/** A question on one of a speaker's nominations. */
export interface ShowcaseSpeakerQuestion {
  id: string;
  podcastId: string;
  title: string;
  /** Filed by a fan (not drafted by our seeding). */
  filed: boolean;
  votes: number;
}

/** A comment a fan left with their vote. */
export interface ShowcaseVoteComment {
  id: string;
  podcastId: string;
  nomineeProfileId: string;
  comment: string;
  isPublic: boolean;
  isFeatured: boolean;
  source: string | null;
}

export interface SpeakerTotals {
  votes: number;
  /** Shows they are nominated on. */
  shows: number;
  /** Distinct people who voted for them. */
  fans: number;
}

/** A show's fan activity (the podcasters search and the claim dialog). */
export interface PodcastActivity {
  votes: number;
  nominations: number;
  statements: number;
  questions: number;
}
