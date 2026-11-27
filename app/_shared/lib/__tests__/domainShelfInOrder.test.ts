import type { ExploreNomination } from "@/lib/explore/types";
import { domainShelfInOrder } from "../browseLogic";

const nomination = (id: string, domains: string[], votes: number): ExploreNomination => ({
  id,
  podcastId: `pod-${id}`,
  guest: `Guest ${id}`,
  guestImage: null,
  xHandle: "",
  podcast: `Show ${id}`,
  podcastSlug: `show-${id}`,
  podcastImage: null,
  votes,
  votes7d: 0,
  tags: [],
  domains,
  href: `/podcasts/show-${id}/guests/guest-${id}`,
});

describe("domainShelfInOrder", () => {
  // A server ranking (the trending order) puts a quieter nomination above a louder one.
  const ranked = [
    nomination("a", ["Politics"], 3),
    nomination("b", ["Technology"], 900),
    nomination("c", ["Politics", "Technology"], 40),
    nomination("d", ["Politics"], 500),
  ];

  it("keeps the ranking's order rather than re-sorting by votes", () => {
    expect(domainShelfInOrder(ranked, "Politics", 3).map((n) => n.id)).toEqual(["a", "c", "d"]);
  });

  it("is empty when the domain has fewer rows than the minimum", () => {
    expect(domainShelfInOrder(ranked, "Technology", 3)).toEqual([]);
    expect(domainShelfInOrder(ranked, "Science", 1)).toEqual([]);
  });

  it("does not mutate the pool", () => {
    const before = ranked.map((n) => n.id);
    domainShelfInOrder(ranked, "Politics", 1);
    expect(ranked.map((n) => n.id)).toEqual(before);
  });
});
