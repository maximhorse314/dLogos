/**
 * Canvas Share candidates — which family may be OFFERED for a given payload.
 *
 * Data, not prose: the hub asks `availability(kind, data)` before it renders,
 * and a family that would draw a hollow or misleading card says so with a
 * reason instead. The default of each entity is always available (it is the
 * fallback the others degrade to); the three conditional families need real
 * facts to earn their composition:
 *
 * - milestone: only at or after a ladder rung (a chip with nothing crossed is
 *   a card about nothing), and at or above the small-count floor the hero
 *   numerals share (a 176px "5" is a big number that reads small);
 * - leaderboard: only with three guests (one or two rows leave the column
 *   two-thirds empty, and a "board" of one is not a board);
 * - momentum: only when the window was MEASURED (null is "not measured", never
 *   0) and the count clears the same small-count floor the hero numerals use.
 *
 * Wave 3: the inventory families each need the fact they exist to state —
 * voices a real comment, top-question an upvoted question, catalyst a
 * catalyst, confirmed a confirmation date, episode-live a published episode,
 * video an approved video, journey three prior shows. Generic and invitation
 * are always available (the composer's card and the ask-card for a brand-new
 * pairing).
 */

import { FIRST_MOVERS_MAX_VOTES, JOURNEY_MIN_SHOWS, SMALL_COUNT_FLOOR, VOTE_LADDER, crossedMilestone, plural, rungGap } from "./copy";
import type { CandidateData, CandidateKind } from "./types";

export interface Availability {
  available: boolean;
  /** Why not, in the register (a fact, no hype), when `available` is false. */
  reason?: string;
}

/** The leaderboard needs this many rows to be a board. */
export const LEADERBOARD_MIN_ROWS = 3;

/** The wall needs this many faces to read as a wall rather than as a ranking. */
export const WALL_MIN_FACES = 4;

/**
 * The money families' one refusal, worded once.
 *
 * Zero, missing and uncountable are the SAME state here by construction:
 * `buildNominationPledgeTotals` drops a row whose total or backer count is not
 * positive, so a loader never holds half a claim, and there is no $0 card to
 * fall back to.
 */
const NO_PLEDGE_POSITION = "No pledge on this nomination yet";

const OK: Availability = { available: true };

export function availability<K extends CandidateKind>(kind: K, data: Extract<CandidateData, { kind: K }>["data"]): Availability {
  switch (kind) {
    case "nomination-milestone": {
      const d = data as Extract<CandidateData, { kind: "nomination-milestone" }>["data"];
      if (d.votes === null) return { available: false, reason: "Vote count unknown" };
      if (crossedMilestone(d.votes) === null) {
        return { available: false, reason: `Below the first milestone (${plural(VOTE_LADDER[0], "vote")}): ${plural(d.votes, "vote")}` };
      }
      if (d.votes < SMALL_COUNT_FLOOR) {
        return { available: false, reason: `Below the floor of ${plural(SMALL_COUNT_FLOOR, "vote")}: ${plural(d.votes, "vote")}` };
      }
      return OK;
    }
    case "podcast-leaderboard": {
      const d = data as Extract<CandidateData, { kind: "podcast-leaderboard" }>["data"];
      if (d.nominationsCount === null) return { available: false, reason: "Nomination count unknown" };
      const n = d.topGuests.length;
      if (n === 0) return { available: false, reason: "No guests nominated yet" };
      if (n < LEADERBOARD_MIN_ROWS) return { available: false, reason: `Needs ${LEADERBOARD_MIN_ROWS} guests to rank: ${plural(n, "guest")} nominated` };
      return OK;
    }
    case "speaker-momentum": {
      const d = data as Extract<CandidateData, { kind: "speaker-momentum" }>["data"];
      if (d.votesInWindow === null) return { available: false, reason: `Not measured over the last ${plural(d.windowDays, "day")}` };
      if (d.votesInWindow < SMALL_COUNT_FLOOR) {
        return {
          available: false,
          reason: `Below the floor of ${plural(SMALL_COUNT_FLOOR, "vote")}: ${plural(d.votesInWindow, "vote")} in the last ${plural(d.windowDays, "day")}`,
        };
      }
      return OK;
    }
    case "nomination-voices": {
      const d = data as Extract<CandidateData, { kind: "nomination-voices" }>["data"];
      if (d.quotes.length === 0) return { available: false, reason: "No comments yet" };
      return OK;
    }
    case "nomination-question": {
      const d = data as Extract<CandidateData, { kind: "nomination-question" }>["data"];
      if (!d.question || !d.question.trim()) return { available: false, reason: "No question asked yet" };
      if (d.wantCount === null) return { available: false, reason: "Upvotes on the question unknown" };
      if (d.wantCount < 1) return { available: false, reason: "No upvotes on the question yet" };
      return OK;
    }
    case "nomination-catalyst": {
      const d = data as Extract<CandidateData, { kind: "nomination-catalyst" }>["data"];
      if (!d.catalyst) return { available: false, reason: "No catalyst yet" };
      return OK;
    }
    case "nomination-catalyst-card": {
      const d = data as Extract<CandidateData, { kind: "nomination-catalyst-card" }>["data"];
      if (!d.catalyst) return { available: false, reason: "Not invited or championing this nomination" };
      return OK;
    }
    case "nomination-confirmed": {
      const d = data as Extract<CandidateData, { kind: "nomination-confirmed" }>["data"];
      if (!d.confirmedOn) return { available: false, reason: "No confirmed episode" };
      return OK;
    }
    case "nomination-episode-live": {
      const d = data as Extract<CandidateData, { kind: "nomination-episode-live" }>["data"];
      if (!d.episodeTitle || !d.episodeTitle.trim()) return { available: false, reason: "No published episode" };
      return OK;
    }
    case "nomination-video": {
      const d = data as Extract<CandidateData, { kind: "nomination-video" }>["data"];
      if (!d.thumbnailUrl) return { available: false, reason: "No approved video" };
      return OK;
    }
    case "nomination-journey": {
      const d = data as Extract<CandidateData, { kind: "nomination-journey" }>["data"];
      if (d.priorShows.length < JOURNEY_MIN_SHOWS) {
        return { available: false, reason: `Needs ${plural(JOURNEY_MIN_SHOWS, "prior show")}: ${plural(d.priorShows.length, "show")} known` };
      }
      return OK;
    }
    // ── The v3 print set ────────────────────────────────────────────────
    //
    // Each reason below is the withhold rule the approved design states in its
    // own caption, so what the gallery says and what the design promised are
    // the same sentence.

    case "speaker-tally":
    case "speaker-tally-centred": {
      const d = data as Extract<CandidateData, { kind: "speaker-tally" }>["data"];
      if (d.votesTotal === null) return { available: false, reason: "Vote total unknown" };
      if (d.votesTotal < SMALL_COUNT_FLOOR) {
        return { available: false, reason: `Below the floor of ${plural(SMALL_COUNT_FLOOR, "vote")}: ${plural(d.votesTotal, "vote")}` };
      }
      return OK;
    }
    case "speaker-rooms": {
      const d = data as Extract<CandidateData, { kind: "speaker-rooms" }>["data"];
      // One plate is a list of one, and the numeral would read "1".
      if (d.topShows.length < 2) return { available: false, reason: `Needs 2 known shows: ${plural(d.topShows.length, "show")} known` };
      return OK;
    }
    case "speaker-duel": {
      const d = data as Extract<CandidateData, { kind: "speaker-duel" }>["data"];
      if (d.topShows.length < 2) return { available: false, reason: `Needs 2 shows with counts: ${plural(d.topShows.length, "show")} known` };
      return OK;
    }
    case "speaker-crowd": {
      const d = data as Extract<CandidateData, { kind: "speaker-crowd" }>["data"];
      if (!d.recentVoters || d.recentVoters.length === 0) return { available: false, reason: "No public voter known" };
      if (d.votesTotal === null) return { available: false, reason: "Vote total unknown" };
      return OK;
    }
    case "speaker-plinth": {
      const d = data as Extract<CandidateData, { kind: "speaker-plinth" }>["data"];
      const room = d.topShows[0];
      if (!room) return { available: false, reason: "No show with a known count" };
      if (room.votes < SMALL_COUNT_FLOOR) {
        return { available: false, reason: `Below the floor of ${plural(SMALL_COUNT_FLOOR, "vote")}: ${plural(room.votes, "vote")} on the top show` };
      }
      return OK;
    }
    case "podcast-board": {
      const d = data as Extract<CandidateData, { kind: "podcast-board" }>["data"];
      if (d.nominationsCount === null) return { available: false, reason: "Nomination count unknown" };
      // A zero is not a number to post.
      if (d.nominationsCount < 1) return { available: false, reason: "No guests nominated yet" };
      return OK;
    }
    case "podcast-wall": {
      const d = data as Extract<CandidateData, { kind: "podcast-wall" }>["data"];
      if (d.nominationsCount === null) return { available: false, reason: "Nomination count unknown" };
      // Three faces is the leaderboard's job; a wall needs to look like a wall.
      if (d.topGuests.length < WALL_MIN_FACES) {
        return { available: false, reason: `Needs ${plural(WALL_MIN_FACES, "guest")}: ${plural(d.topGuests.length, "guest")} known` };
      }
      return OK;
    }
    case "podcast-duel": {
      const d = data as Extract<CandidateData, { kind: "podcast-duel" }>["data"];
      if (d.topGuests.length < 2) return { available: false, reason: `Needs 2 guests with counts: ${plural(d.topGuests.length, "guest")} known` };
      return OK;
    }
    case "podcast-crowd": {
      const d = data as Extract<CandidateData, { kind: "podcast-crowd" }>["data"];
      if (!d.recentVoters || d.recentVoters.length === 0) return { available: false, reason: "No public voter known" };
      if (d.votesTotal === null) return { available: false, reason: "Vote total unknown" };
      return OK;
    }
    case "podcast-podium": {
      const d = data as Extract<CandidateData, { kind: "podcast-podium" }>["data"];
      // A podium of two is the duel family's job.
      if (d.topGuests.length < 3) return { available: false, reason: `Needs 3 guests with counts: ${plural(d.topGuests.length, "guest")} known` };
      return OK;
    }
    case "nomination-voters": {
      const d = data as Extract<CandidateData, { kind: "nomination-voters" }>["data"];
      // Anonymous and private signers are never drawn, so "none public" is a
      // real state rather than a read that failed.
      if (!d.recentVoters || d.recentVoters.length === 0) return { available: false, reason: "No public voter known" };
      if (d.votes === null) return { available: false, reason: "Vote count unknown" };
      return OK;
    }
    case "nomination-next-rung": {
      const d = data as Extract<CandidateData, { kind: "nomination-next-rung" }>["data"];
      if (d.votes === null) return { available: false, reason: "Vote count unknown" };
      if (d.votes < SMALL_COUNT_FLOOR) {
        return { available: false, reason: `Below the floor of ${plural(SMALL_COUNT_FLOOR, "vote")}: ${plural(d.votes, "vote")}` };
      }
      if (rungGap(d.votes) === null) {
        return { available: false, reason: `Past the last rung (${plural(VOTE_LADDER[VOTE_LADDER.length - 1], "vote")})` };
      }
      return OK;
    }
    case "nomination-to-the-host": {
      const d = data as Extract<CandidateData, { kind: "nomination-to-the-host" }>["data"];
      if (d.votes === null) return { available: false, reason: "Vote count unknown" };
      return OK;
    }
    case "nomination-first-movers": {
      const d = data as Extract<CandidateData, { kind: "nomination-first-movers" }>["data"];
      if (d.votes === null) return { available: false, reason: "Vote count unknown" };
      // At the floor and above, the counting families take over: this one's
      // whole premise is that the number is still too small to be the hero.
      if (d.votes >= FIRST_MOVERS_MAX_VOTES) {
        return { available: false, reason: `At or above ${plural(FIRST_MOVERS_MAX_VOTES, "vote")}: ${plural(d.votes, "vote")}` };
      }
      return OK;
    }
    case "nomination-rally-poster": {
      const d = data as Extract<CandidateData, { kind: "nomination-rally-poster" }>["data"];
      // The ask on its own is the engage flow's job, not a card's.
      if (d.votes === null) return { available: false, reason: "Vote count unknown" };
      return OK;
    }

    // ── The money families ──────────────────────────────────────────────
    //
    // `totalsFor()` already drops any row missing either half of D7's pair, so
    // a loader either has both numbers or has null. There is no $0 pledge card:
    // zero, missing and countless are one state and it withholds.

    case "nomination-pledge-pot":
    case "nomination-pledge-milestone": {
      const d = data as Extract<CandidateData, { kind: "nomination-pledge-pot" }>["data"];
      if (d.totalAmountCents === null || d.backerCount === null) return { available: false, reason: NO_PLEDGE_POSITION };
      return OK;
    }
    case "nomination-pledge-backers": {
      const d = data as Extract<CandidateData, { kind: "nomination-pledge-backers" }>["data"];
      if (d.totalAmountCents === null || d.backerCount === null) return { available: false, reason: NO_PLEDGE_POSITION };
      if (d.backers.length === 0) return { available: false, reason: "No backer chose to be named" };
      return OK;
    }
    case "nomination-pledge-backer": {
      const d = data as Extract<CandidateData, { kind: "nomination-pledge-backer" }>["data"];
      // The shipped card renders with either half absent, but a card with
      // NEITHER states nothing at all.
      if (!d.amountLabel && !d.backerName) return { available: false, reason: "No pledge to state" };
      return OK;
    }
    // One fan's own pledge, three templates. The cause card is about the
    // cause, so it needs one; the figure and the pair are about the amount, so
    // a fan who hid the figure (the deck's "Include pledge amount" control) gets
    // neither — a figure card with no figure is nothing, and a pair card without
    // the amount is the invitation card the deck already carries.
    case "nomination-pledge-cause": {
      const d = data as Extract<CandidateData, { kind: "nomination-pledge-cause" }>["data"];
      if (!d.beneficiary) return { available: false, reason: "No beneficiary set for this nomination" };
      return OK;
    }
    case "nomination-pledge-figure":
    case "nomination-pledge-pair": {
      const d = data as Extract<CandidateData, { kind: "nomination-pledge-figure" }>["data"];
      if (d.amountCents === null) return { available: false, reason: "No pledge amount to show" };
      if (!(d.amountCents > 0)) return { available: false, reason: NO_PLEDGE_POSITION };
      return OK;
    }
    case "nomination-pledge-founding": {
      const d = data as Extract<CandidateData, { kind: "nomination-pledge-founding" }>["data"];
      // Retired the moment a position is taken: a founding ask over a pledge
      // that already stands is a false claim (the rail card's labelEmpty rule).
      if (d.backerCount !== null && d.backerCount > 0) {
        return { available: false, reason: `A pledge already stands: ${plural(d.backerCount, "backer")}` };
      }
      return OK;
    }

    case "nomination-voter": {
      const n = (data as Extract<CandidateData, { kind: "nomination-voter" }>["data"]).voterNumber;
      // A guessed or zero position is a false claim about where someone stands.
      if (n === null || !Number.isInteger(n) || n < 1) return { available: false, reason: "No real board position" };
      return OK;
    }
    case "poll-default": {
      const d = data as Extract<CandidateData, { kind: "poll-default" }>["data"];
      if (!d.question.trim()) return { available: false, reason: "No question" };
      return OK;
    }
    case "episode-moment": {
      const d = data as Extract<CandidateData, { kind: "episode-moment" }>["data"];
      if (!d.episodeTitle.trim() || !Number.isFinite(d.seconds) || d.seconds < 0) return { available: false, reason: "No episode moment" };
      return OK;
    }
    case "nomination-boost":
    case "nomination-default":
    case "nomination-generic":
    case "nomination-invitation":
    case "podcast-default":
    case "speaker-default":
    default:
      return OK;
  }
}

/**
 * `availability` over the tagged union. The generic form needs the data's type
 * to match its kind statically; a caller holding `CandidateData` (the hub's
 * gallery) already has that guarantee in the tag, so the cast only restates it.
 */
export function candidateAvailability(item: CandidateData): Availability {
  return availability(item.kind, item.data as Extract<CandidateData, { kind: typeof item.kind }>["data"]);
}
