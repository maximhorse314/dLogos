import type { ExploreNomination, ExploreQuestionCard, ExploreTag } from "@/lib/explore/types";
import { nominationRails } from "../rails";

const nomination = (id: string, domains: string[]): ExploreNomination => ({
  id,
  podcastId: `pod-${id}`,
  guest: `Guest ${id}`,
  guestImage: null,
  xHandle: "",
  podcast: `Show ${id}`,
  podcastSlug: `show-${id}`,
  podcastImage: null,
  votes: 1,
  votes7d: 0,
  tags: [],
  domains,
  href: `/podcasts/show-${id}/guests/guest-${id}`,
});

const question = (id: string): ExploreQuestionCard => ({
  id,
  text: `Question ${id}?`,
  votes: 0,
  guest: "Guest",
  guestImage: null,
  podcast: "Show",
  podcastImage: null,
  href: "/podcasts/show/guests/guest?f=shape",
});

const tagsOf = (rows: ExploreNomination[], domains: string[]): ExploreTag[] =>
  domains.map((domain) => ({ slug: domain, label: domain, count: rows.filter((n) => n.domains.includes(domain)).length }));

describe("nominationRails", () => {
  // Trending order: t1 first. Politics has 4 rows, Technology 3, Science 2 (under the minimum).
  const trending = [
    nomination("t1", ["Politics"]),
    nomination("t2", ["Technology"]),
    nomination("t3", ["Politics", "Science"]),
    nomination("t4", ["Technology"]),
    nomination("t5", ["Politics"]),
    nomination("t6", ["Technology", "Science"]),
    nomination("t7", ["Politics"]),
  ];
  const pools = { trending, most: [], newest: [], tags: tagsOf(trending, ["Science", "Politics", "Technology", "Sports"]) };

  it("makes a shelf of each densest domain with enough rows, in the trending order", () => {
    const { tagShelves } = nominationRails(pools, []);
    expect(tagShelves.map((shelf) => [shelf.tag.slug, shelf.rows.map((n) => n.id)])).toEqual([
      ["Politics", ["t1", "t3", "t5", "t7"]],
      ["Technology", ["t2", "t4", "t6"]],
    ]);
  });

  it("leaves the grid's first page out of the new rail, and draws it only with three fresh rows", () => {
    const grid = Array.from({ length: 12 }, (_, i) => nomination(`g${i}`, []));
    const newest = [nomination("n1", []), grid[0], nomination("n2", []), grid[5], nomination("n3", [])];
    expect(nominationRails({ ...pools, trending: grid, newest }, []).fresh.map((n) => n.id)).toEqual(["n1", "n2", "n3"]);
    expect(nominationRails({ ...pools, trending: grid, newest: newest.slice(0, 3) }, []).fresh).toEqual([]);
  });

  it("draws the questions rail only with three questions", () => {
    expect(nominationRails(pools, [question("q1"), question("q2")]).questions).toEqual([]);
    expect(nominationRails(pools, [question("q1"), question("q2"), question("q3")]).questions).toHaveLength(3);
  });
});
