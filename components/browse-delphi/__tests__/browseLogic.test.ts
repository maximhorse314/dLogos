import {
  deriveDomainPills,
  domainShelves,
  filterPodcasts,
  filterSpeakers,
  formatFollowers,
  podcastGridTitle,
  podcastShelfFor,
  sortPodcasts,
  sortSpeakers,
  speakerGridTitle,
} from "../browseLogic";
import type { BrowsePodcast, BrowseSpeaker } from "../types";

const pod = (over: Partial<BrowsePodcast>): BrowsePodcast => ({
  id: "p1",
  name: "Show",
  slug: "show",
  image: null,
  nominations: 0,
  votes: 0,
  votes30d: 0,
  categories: [],
  domains: [],
  href: "/podcasts/show",
  ...over,
});

const spk = (over: Partial<BrowseSpeaker>): BrowseSpeaker => ({
  id: "s1",
  slug: "s1",
  xHandle: "s1",
  name: "Speaker",
  image: null,
  votes: 0,
  votes7d: 0,
  followers: 0,
  categories: [],
  domains: [],
  href: "/profiles/s1",
  ...over,
});

describe("filterPodcasts", () => {
  const pods = [
    pod({ id: "a", name: "The AI Hour", domains: ["Technology"] }),
    pod({ id: "b", name: "History Talks", domains: ["History & Culture"] }),
  ];

  it("empty facets mean no constraint", () => {
    expect(filterPodcasts(pods, { query: "", domains: [] })).toHaveLength(2);
  });

  it("searches by name and filters by domain", () => {
    expect(filterPodcasts(pods, { query: "ai", domains: [] }).map((p) => p.id)).toEqual(["a"]);
    expect(
      filterPodcasts(pods, { query: "", domains: ["History & Culture"] }).map((p) => p.id),
    ).toEqual(["b"]);
  });
});

describe("sortPodcasts", () => {
  const pods = [
    pod({ id: "a", votes: 10, votes30d: 1, nominations: 9 }),
    pod({ id: "b", votes: 5, votes30d: 8, nominations: 2 }),
    pod({ id: "c", votes: 10, votes30d: 1, nominations: 1 }),
  ];

  it("trending = 30-day count, all-time tiebreak, id last (deterministic)", () => {
    expect(sortPodcasts(pods, "trending").map((p) => p.id)).toEqual(["b", "a", "c"]);
  });

  it("most = all-time votes; nominated = nomination count", () => {
    expect(sortPodcasts(pods, "most").map((p) => p.id)).toEqual(["a", "c", "b"]);
    expect(sortPodcasts(pods, "nominated").map((p) => p.id)).toEqual(["a", "b", "c"]);
  });
});

describe("sortSpeakers", () => {
  const speakers = [
    spk({ id: "a", votes: 50, votes7d: 0, followers: 100 }),
    spk({ id: "b", xHandle: "bryan_johnson", votes: 10, votes7d: 9, followers: 5_000_000 }),
  ];

  it("orders by the sort's own signal", () => {
    expect(sortSpeakers(speakers, "trending")[0].id).toBe("b");
    expect(sortSpeakers(speakers, "most")[0].id).toBe("a");
    expect(sortSpeakers(speakers, "audience")[0].id).toBe("b");
  });

  it("filterSpeakers matches handle as well as name", () => {
    expect(
      filterSpeakers(speakers, { query: "bryan", domains: [] }).map((s) => s.id),
    ).toEqual(["b"]);
  });
});

describe("grid titles", () => {
  it("a search wins the title outright", () => {
    expect(podcastGridTitle("trending", " rogan ")).toBe("\"rogan\"");
    expect(podcastGridTitle("nominated", "")).toBe("Most nominated");
    expect(speakerGridTitle("audience", "")).toBe("Biggest audiences");
  });
});

describe("deriveDomainPills / domainShelves", () => {
  const pods = [
    pod({ id: "a", votes: 3, domains: ["Technology"] }),
    pod({ id: "b", votes: 9, domains: ["Technology"] }),
    pod({ id: "c", votes: 1, domains: ["Technology", "Science"] }),
    pod({ id: "d", votes: 2, domains: ["Technology"] }),
    pod({ id: "e", votes: 5, domains: ["Science"] }),
  ];

  it("pills count by domain, densest first", () => {
    expect(deriveDomainPills(pods)).toEqual([
      { key: "Technology", label: "Technology", count: 4 },
      { key: "Science", label: "Science", count: 2 },
    ]);
  });

  it("a set with no category data yields no pills (speakers today)", () => {
    expect(deriveDomainPills([spk({}), spk({ id: "s2" })])).toEqual([]);
  });

  it("shelves hide under the minimum and order rows by votes", () => {
    const shelves = domainShelves(pods, 4);
    expect(shelves).toHaveLength(1);
    expect(shelves[0].domain).toBe("Technology");
    expect(shelves[0].rows.map((r) => r.id)).toEqual(["b", "a", "d", "c"]);
  });
});

describe("podcastShelfFor", () => {
  const pods = [
    pod({ id: "a", votes: 3, votes30d: 1, domains: ["Technology"] }),
    pod({ id: "b", votes: 9, votes30d: 5, domains: ["Technology"] }),
    pod({ id: "c", votes: 1, votes30d: 0, domains: ["Technology", "Finance"] }),
    pod({ id: "d", votes: 2, votes30d: 0, domains: ["Finance"] }),
  ];

  it("meets the minimum: rows ordered by trending (30-day, then all-time)", () => {
    expect(podcastShelfFor(pods, "Technology", 3).map((p) => p.id)).toEqual(["b", "a", "c"]);
  });

  it("under the minimum yields no shelf — no substitution", () => {
    expect(podcastShelfFor(pods, "Finance", 3)).toEqual([]);
  });
});

describe("formatFollowers", () => {
  it("rounds to K/M without trailing .0", () => {
    expect(formatFollowers(950)).toBe("950");
    expect(formatFollowers(2_000)).toBe("2K");
    expect(formatFollowers(4_400_000)).toBe("4.4M");
  });
});
