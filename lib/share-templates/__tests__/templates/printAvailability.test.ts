/**
 * The v3 print set's withhold rules.
 *
 * ONE THING IS BEING PROVEN THROUGHOUT: a family whose fact is missing is
 * WITHHELD with a reason, and never drawn as a zero. Each rule below is the
 * sentence the approved design put in its own caption, so a card that ships is
 * a card whose promise the register still keeps.
 */

import { availability } from "../../shared/availability";
import type { NominationCardData, NominationPledgeData, PodcastCardData, SpeakerCardData } from "../../shared/types";

const guest = { name: "Michael Saylor", imageUrl: null };
const show = { name: "The Joe Rogan Experience", imageUrl: null };
const fan = (name: string) => ({ name, imageUrl: null });

const speaker = (over: Partial<SpeakerCardData> = {}): SpeakerCardData => ({
  speaker: guest,
  showsCount: 7,
  votesTotal: 403,
  topShows: [
    { show, votes: 333 },
    { show: { name: "Dwarkesh Podcast", imageUrl: null }, votes: 40 },
    { show: { name: "No Priors", imageUrl: null }, votes: 30 },
  ],
  recentVoters: [fan("Sarah K")],
  ...over,
});

const podcast = (over: Partial<PodcastCardData> = {}): PodcastCardData => ({
  podcast: show,
  nominationsCount: 218,
  votesTotal: 3107,
  topGuests: [1186, 890, 333, 120].map((votes, i) => ({ guest: { name: `Guest ${i}`, imageUrl: null }, votes })),
  recentVoters: [fan("Sarah K")],
  ...over,
});

const nomination = (over: Partial<NominationCardData> = {}): NominationCardData => ({
  guest,
  podcast: show,
  votes: 333,
  recentVoters: [fan("Sarah K")],
  ...over,
});

const pledge = (over: Partial<NominationPledgeData> = {}): NominationPledgeData => ({
  guest,
  podcast: show,
  totalAmountCents: 46500,
  backerCount: 8,
  backers: [fan("Sarah K")],
  privateBackerCount: 1,
  beneficiary: { name: "Against Malaria Foundation", logoUrl: null },
  ...over,
});

describe("speaker families", () => {
  it("tally needs a measured total above the small-count floor", () => {
    expect(availability("speaker-tally", speaker()).available).toBe(true);
    expect(availability("speaker-tally", speaker({ votesTotal: null }))).toEqual({ available: false, reason: "Vote total unknown" });
    expect(availability("speaker-tally", speaker({ votesTotal: 4 })).available).toBe(false);
    // The centred variant is the same facts, so it is the same rule.
    expect(availability("speaker-tally-centred", speaker({ votesTotal: null })).available).toBe(false);
  });

  it("rooms and duel need two known shows", () => {
    const one = speaker({ topShows: [{ show, votes: 333 }] });
    expect(availability("speaker-rooms", one).available).toBe(false);
    expect(availability("speaker-duel", one).available).toBe(false);
    expect(availability("speaker-rooms", speaker()).available).toBe(true);
  });

  it("crowd needs a named public voter AND the total", () => {
    expect(availability("speaker-crowd", speaker()).available).toBe(true);
    expect(availability("speaker-crowd", speaker({ recentVoters: [] }))).toEqual({ available: false, reason: "No public voter known" });
    expect(availability("speaker-crowd", speaker({ votesTotal: null })).available).toBe(false);
  });

  it("plinth needs a top show clearing the floor", () => {
    expect(availability("speaker-plinth", speaker()).available).toBe(true);
    expect(availability("speaker-plinth", speaker({ topShows: [] }))).toEqual({ available: false, reason: "No show with a known count" });
    expect(availability("speaker-plinth", speaker({ topShows: [{ show, votes: 3 }] })).available).toBe(false);
  });
});

describe("podcast families", () => {
  it("board withholds on an unknown count and on a real zero", () => {
    expect(availability("podcast-board", podcast()).available).toBe(true);
    expect(availability("podcast-board", podcast({ nominationsCount: null })).available).toBe(false);
    expect(availability("podcast-board", podcast({ nominationsCount: 0 }))).toEqual({ available: false, reason: "No guests nominated yet" });
  });

  it("wall needs four faces, podium three, duel two", () => {
    const three = podcast({ topGuests: podcast().topGuests.slice(0, 3) });
    expect(availability("podcast-wall", three).available).toBe(false);
    expect(availability("podcast-podium", three).available).toBe(true);
    expect(availability("podcast-podium", podcast({ topGuests: podcast().topGuests.slice(0, 2) })).available).toBe(false);
    expect(availability("podcast-duel", podcast({ topGuests: podcast().topGuests.slice(0, 2) })).available).toBe(true);
    expect(availability("podcast-wall", podcast()).available).toBe(true);
  });

  it("crowd needs a named public voter AND the total", () => {
    expect(availability("podcast-crowd", podcast()).available).toBe(true);
    expect(availability("podcast-crowd", podcast({ recentVoters: [] })).available).toBe(false);
    expect(availability("podcast-crowd", podcast({ votesTotal: null })).available).toBe(false);
  });
});

describe("nomination families", () => {
  it("voters needs a named public voter", () => {
    expect(availability("nomination-voters", nomination()).available).toBe(true);
    expect(availability("nomination-voters", nomination({ recentVoters: [] }))).toEqual({ available: false, reason: "No public voter known" });
  });

  it("next rung withholds below the floor and past the last rung", () => {
    expect(availability("nomination-next-rung", nomination()).available).toBe(true);
    expect(availability("nomination-next-rung", nomination({ votes: 4 })).available).toBe(false);
    expect(availability("nomination-next-rung", nomination({ votes: 99999 })).available).toBe(false);
    expect(availability("nomination-next-rung", nomination({ votes: null })).available).toBe(false);
  });

  it("first movers is the SMALL-count family and retires at the floor", () => {
    expect(availability("nomination-first-movers", nomination({ votes: 4 })).available).toBe(true);
    expect(availability("nomination-first-movers", nomination({ votes: 10 })).available).toBe(false);
    expect(availability("nomination-first-movers", nomination({ votes: 333 })).available).toBe(false);
    expect(availability("nomination-first-movers", nomination({ votes: null })).available).toBe(false);
  });

  it("to-the-host and rally poster need only a known count", () => {
    expect(availability("nomination-to-the-host", nomination()).available).toBe(true);
    expect(availability("nomination-to-the-host", nomination({ votes: null })).available).toBe(false);
    expect(availability("nomination-rally-poster", nomination({ votes: null })).available).toBe(false);
  });
});

describe("the money families", () => {
  it("there is no $0 card: a missing half withholds the whole pair", () => {
    expect(availability("nomination-pledge-pot", pledge()).available).toBe(true);
    expect(availability("nomination-pledge-pot", pledge({ totalAmountCents: null })).available).toBe(false);
    // D7: an amount without its count reads as one whale, so it never renders.
    expect(availability("nomination-pledge-pot", pledge({ backerCount: null })).available).toBe(false);
    expect(availability("nomination-pledge-milestone", pledge({ totalAmountCents: null })).available).toBe(false);
  });

  it("backers needs at least one backer who chose to be named", () => {
    expect(availability("nomination-pledge-backers", pledge()).available).toBe(true);
    expect(availability("nomination-pledge-backers", pledge({ backers: [] }))).toEqual({
      available: false,
      reason: "No backer chose to be named",
    });
  });

  it("the personal card needs something to state", () => {
    const base = { guest, podcast: show };
    expect(availability("nomination-pledge-backer", { ...base, amountLabel: "$100", backerName: null }).available).toBe(true);
    expect(availability("nomination-pledge-backer", { ...base, amountLabel: null, backerName: "Sarah K." }).available).toBe(true);
    expect(availability("nomination-pledge-backer", { ...base, amountLabel: null, backerName: null }).available).toBe(false);
  });

  it("the founding ask retires the moment a pledge stands", () => {
    const base = { guest, podcast: show, beneficiary: null };
    expect(availability("nomination-pledge-founding", { ...base, backerCount: null }).available).toBe(true);
    expect(availability("nomination-pledge-founding", { ...base, backerCount: 0 }).available).toBe(true);
    expect(availability("nomination-pledge-founding", { ...base, backerCount: 1 }).available).toBe(false);
  });
});
