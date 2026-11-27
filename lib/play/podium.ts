/** One place on the top-three podium. */
export interface PodiumItem {
  key: string;
  name: string;
  /** Source URL (proxied where it is drawn) or a render-ready one. */
  imageUrl: string | null;
  votes: number;
}

/**
 * The top three by votes, ties to the lower rank. Deliberately not "the first three of the list": a page can pin a
 * just-created, zero-vote nomination to the front of its list, and it must not read as first place.
 */
export function pickTopThree<T>(items: readonly T[], votesOf: (item: T) => number, rankOf: (item: T) => number = () => 0): T[] {
  return [...items].sort((a, b) => votesOf(b) - votesOf(a) || rankOf(a) - rankOf(b)).slice(0, 3);
}
