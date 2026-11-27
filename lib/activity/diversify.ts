/**
 * Diversified sampling for live-activity tickers.
 *
 * Recency alone makes a bad ticker: votes happen far more often than topics or
 * questions, and one enthusiastic fan can own a whole evening, so "the newest N
 * rows" reliably renders as the same person voting over and over. Measured on
 * prod 2026-08-11, the homepage feed was 8 rows carrying 2 distinct fans and
 * nothing but votes.
 *
 * The rules — a vote/other ratio, a per-actor cap shared across both buckets,
 * and a shuffle over a wide window — were already written for
 * GET /api/v2/activity?diversify=true. They live here so the API route and the
 * landing page's own server loader apply ONE definition of a diverse feed
 * instead of drifting into two.
 *
 * Generic over the row type on purpose: the two callers have different shapes
 * (the route's GlobalActivity, the landing's ActivityRow) and neither should
 * have to adopt the other's.
 */

/** Share of the feed given to votes; the rest goes to topics/questions/etc. */
export const DEFAULT_VOTES_RATIO = 0.7;
/** How many rows one actor may occupy, across BOTH buckets. */
export const DEFAULT_PER_ACTOR_CAP = 2;

export interface DiversifyOptions<T> {
  limit: number;
  /** Stable identity for an actor across rows — the cap counts on this. */
  actorKey: (row: T) => string;
  /** Splits the pool into the two buckets the ratio is applied to. */
  isVote: (row: T) => boolean;
  /** Row identity, used when topping one bucket up from the other. */
  idOf: (row: T) => string;
  votesRatio?: number;
  perActorCap?: number;
  /** Injectable so tests can assert the rules without fighting randomness. */
  random?: () => number;
}

/** Fisher-Yates, in place. */
export function shuffleInPlace<T>(arr: T[], random: () => number = Math.random): void {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

/**
 * Shuffle the pool, then take up to `target` rows while enforcing a per-actor
 * cap. `counts` is passed IN so the cap applies across every call that shares
 * it — otherwise one fan could fill their quota in votes and again in topics.
 */
export function sampleWithActorCap<T>(
  pool: T[],
  target: number,
  perActorCap: number,
  counts: Map<string, number>,
  actorKey: (row: T) => string,
  random: () => number = Math.random,
): T[] {
  if (target <= 0 || pool.length === 0) return [];
  const shuffled = [...pool];
  shuffleInPlace(shuffled, random);
  const out: T[] = [];
  for (const item of shuffled) {
    if (out.length >= target) break;
    const key = actorKey(item);
    const used = counts.get(key) ?? 0;
    if (used >= perActorCap) continue;
    counts.set(key, used + 1);
    out.push(item);
  }
  return out;
}

export function diversifyActivity<T>(rows: T[], options: DiversifyOptions<T>): T[] {
  const {
    limit,
    actorKey,
    isVote,
    idOf,
    votesRatio = DEFAULT_VOTES_RATIO,
    perActorCap = DEFAULT_PER_ACTOR_CAP,
    random = Math.random,
  } = options;
  if (limit <= 0 || rows.length === 0) return [];

  const votes = rows.filter(isVote);
  const others = rows.filter((row) => !isVote(row));

  const voteTarget = Math.round(limit * votesRatio);
  const otherTarget = limit - voteTarget;

  const counts = new Map<string, number>();
  const sampledVotes = sampleWithActorCap(votes, voteTarget, perActorCap, counts, actorKey, random);
  const sampledOthers = sampleWithActorCap(others, otherTarget, perActorCap, counts, actorKey, random);
  const sampled = [...sampledVotes, ...sampledOthers];

  // One bucket short (there are rarely as many topics as votes) — top up from
  // the other so the ticker still fills, rather than rendering a half-empty
  // feed to protect a ratio nobody can see.
  if (sampled.length < limit) {
    const usedIds = new Set(sampled.map(idOf));
    const fillerPool = (sampledVotes.length < voteTarget ? others : votes).filter(
      (row) => !usedIds.has(idOf(row)),
    );
    sampled.push(
      ...sampleWithActorCap(fillerPool, limit - sampled.length, perActorCap, counts, actorKey, random),
    );
  }

  shuffleInPlace(sampled, random);
  return sampled.slice(0, limit);
}
