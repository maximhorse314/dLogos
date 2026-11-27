import { LEADERBOARD_MIN_ROWS, availability } from "../../shared/availability";
import { SMALL_COUNT_FLOOR, VOTE_LADDER } from "../../shared/copy";
import { PROD_SNAPSHOT } from "../../fixtures/prodSnapshot";
import { STRESS_FIXTURES } from "../../fixtures/stressFixtures";
import { STRESS_VARIANTS } from "../../fixtures/stressFixtures";
import type { NominationCardData, PodcastCardData, SpeakerMomentumData } from "../../shared/types";

const guest = { name: "Michael Saylor", imageUrl: null };
const podcast = { name: "The Joe Rogan Experience", imageUrl: null };
const nomination = (votes: number | null): NominationCardData => ({ guest, podcast, votes });
const board = (n: number): PodcastCardData => ({
  podcast,
  nominationsCount: n,
  votesTotal: n * 10,
  topGuests: Array.from({ length: n }, (_, i) => ({ guest: { name: `Guest ${i}`, imageUrl: null }, votes: 10 - i })),
});
const momentum = (votesInWindow: number | null): SpeakerMomentumData => ({
  speaker: guest,
  windowDays: 90,
  votesInWindow,
  votesTotal: 1275,
  showsCount: 7,
  topShowsInWindow: [],
});

describe("availability: which family may be offered", () => {
  it("the defaults are always available (they are what the others fall back to)", () => {
    expect(availability("nomination-default", nomination(null))).toEqual({ available: true });
    expect(availability("nomination-default", nomination(0))).toEqual({ available: true });
    expect(availability("podcast-default", board(0))).toEqual({ available: true });
    expect(availability("speaker-default", STRESS_FIXTURES.speaker)).toEqual({ available: true });
  });

  it("milestone: only at or after a rung the numeral floor allows", () => {
    // The floor subsumes any earlier rung, so the two families agree on what
    // is too small to be a hero (the review's product call).
    expect(SMALL_COUNT_FLOOR).toBeGreaterThanOrEqual(VOTE_LADDER[0]);
    expect(availability("nomination-milestone", nomination(SMALL_COUNT_FLOOR)).available).toBe(true);
    expect(availability("nomination-milestone", nomination(333)).available).toBe(true);
    const below = availability("nomination-milestone", nomination(VOTE_LADDER[0] - 1));
    expect(below.available).toBe(false);
    expect(below.reason).toMatch(/first milestone/);
    expect(availability("nomination-milestone", nomination(1)).reason).toBe("Below the first milestone (5 votes): 1 vote");
    // Crossed the 5 rung but under the floor: no 176px "5".
    expect(availability("nomination-milestone", nomination(5))).toEqual({ available: false, reason: "Below the floor of 10 votes: 5 votes" });
    expect(availability("nomination-milestone", nomination(9)).available).toBe(false);
    expect(availability("nomination-milestone", nomination(null))).toEqual({ available: false, reason: "Vote count unknown" });
  });

  it("leaderboard: only with three guests; an empty board is not a board", () => {
    expect(LEADERBOARD_MIN_ROWS).toBe(3);
    expect(availability("podcast-leaderboard", board(3)).available).toBe(true);
    expect(availability("podcast-leaderboard", board(5)).available).toBe(true);
    expect(availability("podcast-leaderboard", board(2))).toEqual({ available: false, reason: "Needs 3 guests to rank: 2 guests nominated" });
    expect(availability("podcast-leaderboard", board(1)).reason).toBe("Needs 3 guests to rank: 1 guest nominated");
    expect(availability("podcast-leaderboard", board(0))).toEqual({ available: false, reason: "No guests nominated yet" });
    // A failed board read (nominationsCount unread) is a different fact than
    // a real zero — the reason must not claim "no guests" when the read
    // never established that.
    expect(availability("podcast-leaderboard", { ...board(0), nominationsCount: null })).toEqual({
      available: false,
      reason: "Nomination count unknown",
    });
  });

  it("momentum: only when measured and at or above the small-count floor", () => {
    expect(availability("speaker-momentum", momentum(SMALL_COUNT_FLOOR)).available).toBe(true);
    expect(availability("speaker-momentum", momentum(1208)).available).toBe(true);
    expect(availability("speaker-momentum", momentum(SMALL_COUNT_FLOOR - 1))).toEqual({
      available: false,
      reason: "Below the floor of 10 votes: 9 votes in the last 90 days",
    });
    expect(availability("speaker-momentum", momentum(0)).available).toBe(false);
    expect(availability("speaker-momentum", momentum(null))).toEqual({ available: false, reason: "Not measured over the last 90 days" });
  });

  it("the prod snapshot offers all six; the stress fixtures withhold the three conditional ones", () => {
    expect(availability("nomination-milestone", PROD_SNAPSHOT.nomination).available).toBe(true);
    expect(availability("podcast-leaderboard", PROD_SNAPSHOT.podcast).available).toBe(true);
    expect(availability("speaker-momentum", PROD_SNAPSHOT.speakerMomentum).available).toBe(true);
    expect(availability("nomination-milestone", STRESS_FIXTURES.nomination).available).toBe(false);
    expect(availability("podcast-leaderboard", STRESS_FIXTURES.podcast).available).toBe(false);
    expect(availability("speaker-momentum", STRESS_FIXTURES.speakerMomentum).available).toBe(false);
  });

  it("reasons keep the register: no em dashes, no exclamation marks, no '1 votes'", () => {
    const reasons = [
      availability("nomination-milestone", nomination(1)).reason,
      availability("podcast-leaderboard", board(1)).reason,
      availability("speaker-momentum", momentum(1)).reason,
      availability("speaker-momentum", momentum(null)).reason,
    ];
    for (const r of reasons) {
      expect(r).toBeTruthy();
      expect(r).not.toMatch(/—|!/);
      expect(r).not.toMatch(/\b1 (votes|guests|days)\b/);
    }
  });
});

describe("availability, wave 3: the inventory families", () => {
  const pair = { guest, podcast };

  it("voices needs a real comment", () => {
    expect(availability("nomination-voices", { ...pair, quotes: [] })).toEqual({ available: false, reason: "No comments yet" });
    expect(availability("nomination-voices", STRESS_VARIANTS.voices[0].data).available).toBe(true);
  });

  it("top question needs an upvoted question, both facts", () => {
    expect(availability("nomination-question", { ...pair, question: null, asker: null, wantCount: 3 })).toEqual({ available: false, reason: "No question asked yet" });
    expect(availability("nomination-question", { ...pair, question: "  ", asker: null, wantCount: 3 }).available).toBe(false);
    expect(availability("nomination-question", { ...pair, question: "What?", asker: null, wantCount: null })).toEqual({
      available: false,
      reason: "Upvotes on the question unknown",
    });
    expect(availability("nomination-question", { ...pair, question: "What?", asker: null, wantCount: 0 })).toEqual({
      available: false,
      reason: "No upvotes on the question yet",
    });
    expect(availability("nomination-question", { ...pair, question: "What?", asker: null, wantCount: 1 }).available).toBe(true);
  });

  it("catalyst needs a catalyst", () => {
    expect(availability("nomination-catalyst", { ...pair, catalyst: null, descriptor: null })).toEqual({ available: false, reason: "No catalyst yet" });
    expect(availability("nomination-catalyst", { ...pair, catalyst: guest, descriptor: null }).available).toBe(true);
  });

  it("generic and invitation are always available (the composer's card, the ask-card)", () => {
    expect(availability("nomination-generic", { ...pair, headline: "", body: null })).toEqual({ available: true });
    expect(availability("nomination-invitation", pair)).toEqual({ available: true });
  });

  it("the outcome families need their fact", () => {
    expect(availability("nomination-confirmed", { ...pair, confirmedOn: null })).toEqual({ available: false, reason: "No confirmed episode" });
    expect(availability("nomination-confirmed", { ...pair, confirmedOn: "2026-09-04" })).toEqual({ available: true });
    expect(availability("nomination-episode-live", { ...pair, episodeTitle: null, thumbnailUrl: null })).toEqual({ available: false, reason: "No published episode" });
    expect(availability("nomination-episode-live", { ...pair, episodeTitle: "Ep. 1", thumbnailUrl: null })).toEqual({ available: true });
    expect(availability("nomination-video", { ...pair, thumbnailUrl: null, fan: null })).toEqual({ available: false, reason: "No approved video" });
    expect(availability("nomination-video", { ...pair, thumbnailUrl: "/x.png", fan: null })).toEqual({ available: true });
  });

  it("journey needs three prior chairs", () => {
    const show = { name: "Dwarkesh Podcast", imageUrl: null };
    expect(availability("nomination-journey", { ...pair, priorShows: [] })).toEqual({ available: false, reason: "Needs 3 prior shows: 0 shows known" });
    expect(availability("nomination-journey", { ...pair, priorShows: [show, show] })).toEqual({ available: false, reason: "Needs 3 prior shows: 2 shows known" });
    expect(availability("nomination-journey", { ...pair, priorShows: [show, show, show] })).toEqual({ available: true });
  });

  it("the prod snapshot: real facts offered, absent prod facts withheld", () => {
    expect(availability("nomination-voices", PROD_SNAPSHOT.voices).available).toBe(true);
    expect(availability("nomination-question", PROD_SNAPSHOT.question).available).toBe(true);
    expect(availability("nomination-catalyst", PROD_SNAPSHOT.catalyst).available).toBe(true);
    expect(availability("nomination-confirmed", PROD_SNAPSHOT.confirmed).available).toBe(false);
    expect(availability("nomination-episode-live", PROD_SNAPSHOT.episode).available).toBe(false);
    expect(availability("nomination-video", PROD_SNAPSHOT.video).available).toBe(false);
    expect(availability("nomination-journey", PROD_SNAPSHOT.journey).available).toBe(false);
    // Every stress variant of the new families renders (that is what they are for).
    for (const key of ["voices", "question", "catalyst", "generic", "invitation", "confirmed", "episode", "video", "journey"] as const) {
      const kind = (
        {
          voices: "nomination-voices",
          question: "nomination-question",
          catalyst: "nomination-catalyst",
          generic: "nomination-generic",
          invitation: "nomination-invitation",
          confirmed: "nomination-confirmed",
          episode: "nomination-episode-live",
          video: "nomination-video",
          journey: "nomination-journey",
        } as const
      )[key];
      for (const v of STRESS_VARIANTS[key]) {
        expect({ key, label: v.label, available: availability(kind, v.data as never).available }).toEqual({ key, label: v.label, available: true });
      }
    }
  });
});
