/** @jest-environment node */
jest.mock("../rankings", () => ({ listNominationsForPodcast: jest.fn(), listNominationsForSpeaker: jest.fn() }));

import { rankShowSpeakers } from "../recommendations";
import type { RankedNomination } from "../types";

const show = (id: string) => ({ id, slug: id, name: `Show ${id}`, imageUrl: null, categories: [] });
const nom = (showId: string, personId: string, votes: number, name = personId): RankedNomination => ({
  podcast: show(showId),
  nominee: { id: personId, slug: personId, xHandle: personId, name, imageUrl: null },
  votes,
  recentVotes: 0,
  firstVoteAt: null,
  lastVoteAt: null,
});

describe("rankShowSpeakers", () => {
  it("ranks people by their votes across the picked shows", () => {
    const ranked = rankShowSpeakers([[nom("a", "p1", 5), nom("a", "p2", 30)], [nom("b", "p3", 12)]], 10);
    expect(ranked.map((r) => [r.person.id, r.votes])).toEqual([
      ["p2", 30],
      ["p3", 12],
      ["p1", 5],
    ]);
  });

  it("adds a person's votes on every picked show and names the show that wants them most", () => {
    const [top] = rankShowSpeakers([[nom("a", "p1", 4)], [nom("b", "p1", 9)], [nom("c", "p2", 10)]], 10);
    expect(top.person.id).toBe("p1");
    expect(top.votes).toBe(13);
    expect(top.wantedOn.name).toBe("Show b");
  });

  it("breaks ties by name and stops at the limit", () => {
    const ranked = rankShowSpeakers([[nom("a", "z", 3, "Zed"), nom("a", "y", 3, "Amy"), nom("a", "x", 1, "Xi")]], 2);
    expect(ranked.map((r) => r.person.name)).toEqual(["Amy", "Zed"]);
  });

  it("is empty with no picked shows", () => {
    expect(rankShowSpeakers([], 10)).toEqual([]);
  });
});
