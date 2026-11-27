/**
 * One pair for the nominate pair stage's teaser: a well-known person on a show
 * they are REALLY nominated on, in the database the request ran against.
 * Image URLs are raw (the client resolves and proxies them); `face` is a
 * same-origin photo from public/faces.
 */
export interface TeaserNomination {
  /** `${podcastId}:${profileId}`, stable for React keys and the rotation. */
  key: string;
  face: string;
  /** Real signatures on this nomination, at request time. */
  votes: number;
  speaker: {
    profileId: string;
    slug: string | null;
    /** Bare (no "@"), or null for an X-less nominee. */
    handle: string | null;
    name: string;
    imageUrl: string | null;
  };
  show: {
    id: string;
    slug: string;
    name: string;
    imageUrl: string | null;
  };
}
