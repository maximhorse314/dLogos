import {
  filterPolls,
  matchesQuery,
  pollDomainPills,
  pollDomains,
  pollPersonPills,
  personKeyOf,
  pollShowPills,
  sortPolls,
} from "../pollsLogic";
import type { Poll } from "@/services/polls";

function poll(over: Partial<Poll> = {}): Poll {
  return {
    id: "p1",
    slug: "which-mic-abc123",
    kind: "guest",
    archetype: "which_mic",
    question: "Which mic should Saylor take first?",
    stake: "Sets the shape the room pitches to the show.",
    categories: ["technology"],
    status: "open",
    source: "ai",
    subject: {
      type: "nomination",
      id: "n1",
      name: "Michael Saylor",
      image: null,
      href: "/podcasts/jre/guests/saylor",
      shape: "person",
      podcastName: "The Joe Rogan Experience",
    },
    options: [
      { id: "a", position: 0, label: "Four hours, no cuts", votesCount: 3, isWinner: false, entity: null },
      { id: "b", position: 1, label: "A tight ninety", votesCount: 1, isWinner: false, entity: null },
    ],
    votesCount: 4,
    openedAt: "2026-08-01T00:00:00Z",
    decidedAt: null,
    outcome: null,
    createdAt: "2026-08-01T00:00:00Z",
    ...over,
  };
}

describe("matchesQuery", () => {
  it("finds a poll by its question, its options, and who it is about", () => {
    const p = poll();
    expect(matchesQuery(p, "mic")).toBe(true);
    expect(matchesQuery(p, "ninety")).toBe(true);
    expect(matchesQuery(p, "saylor")).toBe(true);
    expect(matchesQuery(p, "rogan")).toBe(true);
    expect(matchesQuery(p, "")).toBe(true);
  });

  /**
   * The stake is no longer rendered on a card, so searching it would surface a
   * poll for words the reader cannot see anywhere on it.
   */
  it("does not search the stake, which the card does not show", () => {
    expect(matchesQuery(poll(), "pitches to the show")).toBe(false);
  });

  it("misses what is not there", () => {
    expect(matchesQuery(poll(), "elon")).toBe(false);
  });
});

describe("pills and filtering", () => {
  it("groups by show and puts the busiest first", () => {
    const jre = poll({ id: "p1" });
    const jre2 = poll({ id: "p2" });
    const other = poll({
      id: "p3",
      subject: { ...poll().subject!, podcastName: "Dwarkesh Podcast" },
    });
    const pills = pollShowPills([jre, other, jre2]);
    expect(pills[0]).toMatchObject({ label: "The Joe Rogan Experience", count: 2 });
    expect(pills.map((p) => p.count)).toEqual([2, 1]);
  });

  it("narrows by show and by query together", () => {
    const jre = poll({ id: "p1" });
    const other = poll({
      id: "p3",
      question: "Should Dwarkesh split the energy episode?",
      subject: { ...poll().subject!, podcastName: "Dwarkesh Podcast" },
    });
    expect(filterPolls([jre, other], { query: "energy", shows: [], domains: [] })).toHaveLength(1);
    expect(
      filterPolls([jre, other], { query: "", shows: ["Dwarkesh Podcast"], domains: [] }).map((p) => p.id),
    ).toEqual(["p3"]);
  });
});

describe("sortPolls", () => {
  it("ranks by votes, then by recency", () => {
    const quiet = poll({ id: "quiet", votesCount: 1, createdAt: "2026-08-05T00:00:00Z" });
    const loud = poll({ id: "loud", votesCount: 40, createdAt: "2026-08-01T00:00:00Z" });
    expect(sortPolls([quiet, loud], "most").map((p) => p.id)).toEqual(["loud", "quiet"]);
    expect(sortPolls([loud, quiet], "new").map((p) => p.id)).toEqual(["quiet", "loud"]);
  });
});

/**
 * Categories were empty on every poll because the debug fixture used
 * "technology" — a DOMAIN, not a registry slug — so normalization dropped it.
 * These pin the browse side of that: real slugs resolve to a domain, and the
 * pills come from what the board holds rather than a fixed list that can point
 * at nothing.
 */
describe("category facet", () => {
  it("resolves real slugs up to their domain and ignores junk", () => {
    expect(pollDomains(poll({ categories: ["crypto", "ai"] }))).toEqual(["Technology"]);
    expect(pollDomains(poll({ categories: ["technology"] }))).toEqual([]);
    expect(pollDomains(poll({ categories: [] }))).toEqual([]);
  });

  it("derives pills from the board, biggest first", () => {
    const pills = pollDomainPills([
      poll({ id: "a", categories: ["crypto"] }),
      poll({ id: "b", categories: ["ai"] }),
      poll({ id: "c", categories: ["politics"] }),
      poll({ id: "d", categories: [] }),
    ]);
    expect(pills[0]).toMatchObject({ label: "Technology", count: 2 });
    expect(pills.map((p) => p.count).reduce((a, b) => a + b, 0)).toBe(3);
  });

  it("ORs within the facet and ANDs across facets", () => {
    const tech = poll({ id: "t", categories: ["crypto"] });
    const pol = poll({
      id: "p",
      categories: ["politics"],
      subject: { ...poll().subject!, podcastName: "Dwarkesh Podcast" },
    });
    const both = filterPolls([tech, pol], { query: "", shows: [], domains: ["Technology", "Politics"] });
    expect(both).toHaveLength(2);

    // A domain the show does not carry narrows to nothing, rather than widening.
    const crossed = filterPolls([tech, pol], {
      query: "",
      shows: ["Dwarkesh Podcast"],
      domains: ["Technology"],
    });
    expect(crossed).toHaveLength(0);
  });

  it("an uncategorised poll is hidden by a category filter, not silently kept", () => {
    const none = poll({ id: "n", categories: [] });
    expect(filterPolls([none], { query: "", shows: [], domains: ["Technology"] })).toHaveLength(0);
    expect(filterPolls([none], { query: "", shows: [], domains: [] })).toHaveLength(1);
  });
});

describe("people facet and answered", () => {
  const speaker = poll({
    id: "sp",
    subject: { ...poll().subject!, type: "speaker", name: "Bryan Johnson", podcastName: undefined },
  });
  const nomination = poll({ id: "nom" }); // Michael Saylor on JRE
  const show = poll({
    id: "show",
    subject: { ...poll().subject!, type: "podcast", name: "Dwarkesh Podcast", podcastName: undefined },
  });

  it("reads the person from a speaker and from a nomination, and nobody from a show", () => {
    expect(personKeyOf(speaker)).toBe("Bryan Johnson");
    expect(personKeyOf(nomination)).toBe("Michael Saylor");
    expect(personKeyOf(show)).toBeNull();
  });

  it("counts a person once per poll, biggest first", () => {
    const pills = pollPersonPills([speaker, nomination, show, poll({ id: "again" })]);
    expect(pills[0]).toMatchObject({ label: "Michael Saylor", count: 2 });
    expect(pills.map((p) => p.label)).not.toContain("Dwarkesh Podcast");
  });

  it("a people filter excludes a show poll rather than quietly keeping it", () => {
    const out = filterPolls([speaker, nomination, show], {
      query: "",
      shows: [],
      domains: [],
      people: ["Bryan Johnson"],
    });
    expect(out.map((p) => p.id)).toEqual(["sp"]);
  });

  it("narrows to what this browser answered, and is off when not asked for", () => {
    const answered = new Set(["nom"]);
    expect(
      filterPolls([speaker, nomination, show], { query: "", shows: [], domains: [], answeredIds: answered })
        .map((p) => p.id),
    ).toEqual(["nom"]);
    // No set supplied = the filter does not apply, rather than matching nothing.
    expect(
      filterPolls([speaker, nomination, show], { query: "", shows: [], domains: [] }),
    ).toHaveLength(3);
  });

  it("orders answered like newest, since it is a filter and not an order", () => {
    const older = poll({ id: "old", createdAt: "2026-08-01T00:00:00Z", votesCount: 99 });
    const newer = poll({ id: "new", createdAt: "2026-08-09T00:00:00Z", votesCount: 1 });
    expect(sortPolls([older, newer], "answered").map((p) => p.id)).toEqual(["new", "old"]);
  });
});
