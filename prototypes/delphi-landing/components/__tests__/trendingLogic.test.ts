import { NOMINEES, WALL_SHOWS, type Nominee } from "../data";
import {
  SPEAKER_DESCRIPTORS,
  STACK_LIMIT,
  categoriesFor,
  showsAskedOn,
  speakersAskedFor,
  trendingShows,
  trendingSpeakers,
} from "../trendingLogic";

const nominee = (over: Partial<Nominee>): Nominee => ({
  handle: "h",
  name: "Name",
  shortName: "Name",
  imageUrl: "",
  votes: 0,
  showName: "A Show",
  showSlug: "a-show",
  showImageUrl: "",
  href: "/podcasts/a-show/guests/h",
  ...over,
});

describe("trendingSpeakers", () => {
  it("sums votes across shows for a person nominated more than once", () => {
    const rows = trendingSpeakers(
      [
        nominee({ handle: "aoc", votes: 7, showName: "Show A" }),
        nominee({ handle: "solo", votes: 10 }),
        nominee({ handle: "aoc", votes: 8, showName: "Show B" }),
      ],
      5
    );
    const aoc = rows.find((r) => r.handle === "aoc");
    expect(aoc?.totalVotes).toBe(15);
    // Identity follows the STRONGEST nomination, not the first mention.
    expect(aoc?.topShowName).toBe("Show B");
    // And the person appears once, not per pairing.
    expect(rows.filter((r) => r.handle === "aoc")).toHaveLength(1);
  });

  it("ranks by total votes, strongest first, and respects the limit", () => {
    const rows = trendingSpeakers(NOMINEES, 6);
    expect(rows).toHaveLength(6);
    const totals = rows.map((r) => r.totalVotes);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    // Pin the real leader so a data refresh that reshuffles is a visible diff.
    expect(rows[0].handle).toBe("richardheartwin");
    expect(rows[0].totalVotes).toBe(1185);
  });

  it("gives every rendered speaker a curated descriptor, not the fallback", () => {
    // The fallback exists so a data refresh can't render a blank line, but the
    // six faces actually shown should each be a deliberate choice.
    for (const r of trendingSpeakers(NOMINEES, 6)) {
      expect(SPEAKER_DESCRIPTORS[r.handle]).toBeDefined();
    }
  });
});

describe("trendingShows", () => {
  it("ranks by votes, strongest first, and respects the limit", () => {
    const rows = trendingShows(WALL_SHOWS, 5);
    expect(rows).toHaveLength(5);
    expect(rows[0].name).toBe("The Joe Rogan Experience");
    const votes = rows.map((r) => r.votes);
    expect(votes).toEqual([...votes].sort((a, b) => b - a));
  });

  it("is safe on an empty list", () => {
    expect(trendingShows([], 5)).toEqual([]);
  });
});

describe("categoriesFor", () => {
  it("splits the curated descriptor into one pill per category", () => {
    expect(categoriesFor("saylor")).toEqual(["Bitcoin", "Markets"]);
  });

  it("yields NO pills for an unknown handle rather than a sentence in a pill", () => {
    expect(categoriesFor("someone-new")).toEqual([]);
  });

  it("keeps descriptors in the two-label register, no em dashes", () => {
    for (const label of Object.values(SPEAKER_DESCRIPTORS)) {
      expect(label).toMatch(/^[^·—]+ · [^·—]+$/);
    }
  });
});

describe("stacked marks", () => {
  it("gives every rendered speaker at least one show they are asked on", () => {
    // The row's stack is its only statement of WHERE the demand is; an empty
    // one would leave the rail saying a person is trending and nothing else.
    for (const sp of trendingSpeakers(NOMINEES, 6)) {
      expect(showsAskedOn(sp.handle).length).toBeGreaterThan(0);
    }
  });

  it("gives every rendered show faces to carry", () => {
    for (const show of trendingShows(WALL_SHOWS, 5)) {
      expect(speakersAskedFor(show.slug).length).toBeGreaterThan(0);
    }
  });

  it("caps both stacks so the overlap stays legible", () => {
    expect(showsAskedOn("richardheartwin").length).toBeLessThanOrEqual(STACK_LIMIT);
    expect(speakersAskedFor("the-joe-rogan-experience-684639a4").length).toBeLessThanOrEqual(STACK_LIMIT);
    expect(showsAskedOn("richardheartwin", 1)).toHaveLength(1);
  });

  it("is empty, not undefined, for a subject with no record", () => {
    expect(showsAskedOn("nobody")).toEqual([]);
    expect(speakersAskedFor("no-such-show")).toEqual([]);
  });
});
