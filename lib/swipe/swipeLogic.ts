import { VOTE_LADDER } from "@/lib/share-templates/shared/copy";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import type { SpinLanding } from "@/lib/spin/types";
import type { SwipeDir, SwipeFilter, SwipeRoom, SwipeRoomData, SwipeVote } from "./types";
import { imageUrlOr, optimizedImageSrc } from "@/lib/images/renderable";

/**
 * The deck's rules, pure so they are tested rather than eyeballed: ordering,
 * the filter, the milestone ladder, and the bridge into Spin's vote and share
 * code (which speaks in `SpinLanding`s).
 */

export const DEFAULT_FILTER: SwipeFilter = { sort: "for-you", domain: null };

/** How long a vote waits on screen, undoable, before it is sent. */
export const PENDING_MS = 5000;

const NUM = new Intl.NumberFormat("en-US");
export const fmt = (n: number): string => NUM.format(Math.round(n));

/**
 * The biggest avatar the host serves. X hands out `_normal` (48px) and
 * `_bigger` (73px) links that go soft across a whole card; `_400x400` is the
 * same picture at a size that holds up.
 */
export function largestAvatar(url: string | null): string | null {
  if (!url) return null;
  if (!/pbs\.twimg\.com\/profile_images\//.test(url)) return url;
  return url.replace(/_(normal|bigger|mini|200x200|x96)(\.(?:jpe?g|png|webp))$/i, "_400x400$2");
}

/** A renderable source resized by the image optimizer to `width` (one of next.config's sizes), or null. */
function renderable(url: string | null, width: number): string | null {
  if (!url) return null;
  try {
    const src = imageUrlOr(url, "");
    return src ? optimizedImageSrc(src, width) : null;
  } catch {
    return null;
  }
}

/**
 * A shipped room, ready to render: its images resized by the optimizer (the card's photo for a
 * ~420 px card at 2x, the show's art for its small mark), never the raw upstream file, and its
 * page link. The deck preloads these same URLs, so a card paints the bytes it warmed.
 */
export function withImages(room: SwipeRoomData): SwipeRoom {
  return {
    ...room,
    guestImage: renderable(room.guestImageRaw, 828),
    showImage: renderable(room.showImageRaw, 256),
    href: `/podcasts/${room.podcastSlug}/guests/${room.nomineeSlug}`,
  };
}

const byVotes = (a: SwipeRoom, b: SwipeRoom) => b.votes - a.votes || a.id.localeCompare(b.id);

/**
 * The deck, as room ids.
 *
 *  for-you  what moved this week, then the most-backed, with a newer
 *           nomination every fourth card so the deck is not only the giants
 *  top      most votes first
 *  new      newest nominations first, then the rest by votes
 *
 * Rooms this person voted on in an earlier visit are left out. Rooms they
 * skipped on this device go to the back, in the same order, so a returning fan
 * starts on something they have not seen.
 */
export function orderDeck(
  rooms: readonly SwipeRoom[],
  filter: SwipeFilter,
  seen: { skipped: ReadonlySet<string>; voted: ReadonlySet<string> }
): string[] {
  const pool = rooms.filter((r) => !seen.voted.has(r.id) && (!filter.domain || r.domains.includes(filter.domain)));
  let ordered: SwipeRoom[];
  if (filter.sort === "top") {
    ordered = [...pool].sort(byVotes);
  } else if (filter.sort === "new") {
    ordered = [...pool.filter((r) => r.fresh), ...pool.filter((r) => !r.fresh).sort(byVotes)];
  } else {
    const hot = pool.filter((r) => r.votes7d > 0).sort((a, b) => b.votes7d - a.votes7d || byVotes(a, b));
    const rest = pool.filter((r) => r.votes7d === 0 && !r.fresh).sort(byVotes);
    const fresh = pool.filter((r) => r.votes7d === 0 && r.fresh);
    const mixed: SwipeRoom[] = [];
    let f = 0;
    rest.forEach((r, i) => {
      mixed.push(r);
      if ((i + 1) % 3 === 0 && f < fresh.length) mixed.push(fresh[f++]);
    });
    ordered = [...hot, ...mixed, ...fresh.slice(f)];
  }
  // The fan's own matches (onboarding) lead, in the order they were matched; a page's own nominations come before
  // the new pairings it was topped up with, whatever the numbers say.
  const picked = ordered.filter((r) => r.pick !== undefined).sort((a, b) => (a.pick ?? 0) - (b.pick ?? 0));
  ordered = [...picked, ...ordered.filter((r) => r.pick === undefined && !r.fill), ...ordered.filter((r) => r.pick === undefined && r.fill)];
  return [...ordered.filter((r) => !seen.skipped.has(r.id)), ...ordered.filter((r) => seen.skipped.has(r.id))].map((r) => r.id);
}

/**
 * Onboarding's deck: the rooms matched to the fan's picks first, ranked (`pick`), then the rest of the site's deck,
 * each room once. A matched room the site's deck also holds takes the site's copy (its week's votes, its freshness).
 */
export function picksFirst(picked: readonly SwipeRoomData[], site: readonly SwipeRoomData[]): SwipeRoomData[] {
  const siteById = new Map(site.map((r) => [r.id, r]));
  const first = picked.map((r, i) => ({ ...(siteById.get(r.id) ?? r), pick: i }));
  const matched = new Set(first.map((r) => r.id));
  return [...first, ...site.filter((r) => !matched.has(r.id))];
}

/**
 * The deck after a shuffle: everything already behind the fan stays where it is, the landing comes up next, and
 * the rest of what is ahead is dealt again in a random order (the card that was on top goes back into it, so a
 * shuffle never skips anything).
 */
export function reshuffle(seq: readonly string[], idx: number, landingId: string, rng: () => number = Math.random): string[] {
  const rest = seq.slice(idx).filter((id) => id !== landingId);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [...seq.slice(0, idx), landingId, ...rest];
}

/**
 * A turn of a page's deck (useIdleRotation): `id` moves from where it stands to the back of what is ahead. Cards
 * already decided never move, and a card that is not ahead, or already last, is left where it is.
 */
export function rotateSeq(seq: string[], idx: number, id: string): string[] {
  const i = seq.indexOf(id);
  if (i < idx || i >= seq.length - 1) return seq;
  return [...seq.slice(0, i), ...seq.slice(i + 1), id];
}

/** A turn taken back: `id` returns to the top of what is ahead, everything else keeping its order. */
export function unrotateSeq(seq: string[], idx: number, id: string): string[] {
  const i = seq.indexOf(id);
  if (i <= idx) return seq;
  return [...seq.slice(0, idx), id, ...seq.slice(idx).filter((x) => x !== id)];
}

/** The categories worth filtering on: ones at least two rooms share, most rooms first. */
export function domainOptions(rooms: readonly SwipeRoom[]): Array<{ domain: string; rooms: number }> {
  const counts = new Map<string, number>();
  for (const r of rooms) for (const d of r.domains) counts.set(d, (counts.get(d) ?? 0) + 1);
  return Array.from(counts, ([domain, n]) => ({ domain, rooms: n }))
    .filter((o) => o.rooms >= 2)
    .sort((a, b) => b.rooms - a.rooms || a.domain.localeCompare(b.domain));
}

export function isDefaultFilter(filter: SwipeFilter): boolean {
  return filter.sort === DEFAULT_FILTER.sort && filter.domain === DEFAULT_FILTER.domain;
}

/* ── Counts ────────────────────────────────────────────────────────── */

/** The count a card shows: the room's own, or the fan's voter number once that is higher. */
export function shownCount(room: SwipeRoom, vote: SwipeVote | undefined): number {
  return Math.max(room.votes, vote?.voterNumber ?? 0);
}

/**
 * The goal a card's bar reaches for: the nomination page's own (`getFOMOMilestone`), so a card, its room sheet and
 * the page it opens never name different goals, and the bar always reads nearly full. The celebration below is a
 * separate thing: it fires on the share cards' ladder (`VOTE_LADDER`), not on this goal.
 */
export function goalStep(votes: number): { goal: number; toGo: number; progress: number } {
  const goal = getFOMOMilestone(votes);
  return { goal, toGo: Math.max(0, goal - votes), progress: Math.min(1, Math.max(0, votes / goal)) };
}

/* ── The drag ───────────────────────────────────────────────────────── */

/** How far a release has to be to count on distance alone. */
export const SWIPE_DISTANCE = 110;
/** How fast a flick has to be to count short of that line. */
const SWIPE_SPEED = 650;
/** How far toward a side the card must already be for a flick that way to count. */
const SWIPE_FLICK_MIN = 40;

/**
 * Which way a released drag throws the card, or null to spring it back. Past the line counts, unless the card is
 * coming back fast. Short of it, a fast flick counts only toward the side the card is already on. A drag pulled
 * back fast (out and straight back) springs back rather than throwing the card the other way, which used to cast
 * a vote the fan had just pulled back from.
 */
export function releaseDirection(offsetX: number, velocityX: number): SwipeDir | null {
  if ((offsetX > SWIPE_DISTANCE && velocityX > -SWIPE_SPEED) || (offsetX > SWIPE_FLICK_MIN && velocityX > SWIPE_SPEED)) return "right";
  if ((offsetX < -SWIPE_DISTANCE && velocityX < SWIPE_SPEED) || (offsetX < -SWIPE_FLICK_MIN && velocityX < -SWIPE_SPEED)) return "left";
  return null;
}

/** A voter number that lands exactly on a rung: this fan's vote is the one that got it there. */
export function isMilestone(voterNumber: number | null | undefined): voterNumber is number {
  return typeof voterNumber === "number" && VOTE_LADDER.includes(voterNumber);
}

/** A vote that is in, or on its way: the card treats it as voted. */
export function hasVoted(vote: SwipeVote | undefined): boolean {
  return Boolean(vote && vote.status !== "failed" && vote.status !== "needs-auth");
}

/* ── Spin's vote and share code speaks in landings ─────────────────── */

/**
 * A room as the `SpinLanding` Spin's vote path (`castSpinVote`) and share deck
 * (`useSpinShareDeck`) take. The images are the SOURCE URLs: the vote target
 * mints the nomination's share card from them, and a target without the show's
 * artwork pinned an initials plate as its og:image once (BLD-2494, g186).
 *
 * `uncharted` because a swipe room has no researched take, which keeps "the
 * pitch" card and its headline out of the share deck.
 */
export function toLanding(room: SwipeRoom): SpinLanding {
  return {
    id: `swipe:${room.id}`,
    card: {
      speakerKey: room.nomineeSlug,
      showKey: room.podcastSlug,
      verdict: "uncharted",
      headline: "",
      line: "",
      sources: [],
      // A new pairing is not a nomination until this vote makes it one.
      existing: room.fill ? null : { votes: room.votes, href: room.href },
      origin: "real",
    },
    speaker: {
      key: `swipe:${room.nomineeSlug}`,
      name: room.guest,
      tagline: "",
      imageUrl: room.guestImageRaw ?? "",
      dlogosSlug: room.nomineeSlug,
      xHandle: room.xHandle || null,
    },
    show: {
      key: `swipe:${room.podcastSlug}`,
      name: room.show,
      host: "",
      imageUrl: room.showImageRaw ?? "",
      dlogosId: room.podcastId,
      dlogosSlug: room.podcastSlug,
    },
  };
}

/* ── Already voted, from the server ────────────────────────────────── */

/** One pair for `loadPriorVotes`, by the nominee's profile id (a room without one cannot be asked). */
export function statusRequest(room: SwipeRoom): { podcast_id: string; nominee_profile_id: string } | null {
  return room.nomineeProfileId ? { podcast_id: room.podcastId, nominee_profile_id: room.nomineeProfileId } : null;
}

/** The key `loadPriorVotes` answers under for a room (`podcastId:nomineeProfileId`). */
export function statusKey(room: SwipeRoom): string | null {
  return room.nomineeProfileId ? `${room.podcastId}:${room.nomineeProfileId}` : null;
}

/* ── Words ─────────────────────────────────────────────────────────── */

export function momentumLabel(room: SwipeRoom): string | null {
  return room.votes7d > 0 ? `+${fmt(room.votes7d)} this week` : null;
}

export function milestoneLine(room: SwipeRoom, n: number): string {
  return `${room.guest} on ${room.show} just reached ${fmt(n)} votes. Yours was number ${fmt(n)}.`;
}
