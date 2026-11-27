import { catalystCardData, cutQuote, CARD_QUOTE_MAX } from "../cardData";
import type { CatalystNomination } from "@/services/catalysts";

const nomination = (over: Partial<CatalystNomination> = {}): CatalystNomination => ({
  catalystId: "cat-1",
  podcast: { id: "pod", name: "Lex Fridman Podcast", slug: "lex", imageUrl: null },
  nominee: { id: "nom", name: "Sam Altman", slug: "sam-altman-1", handle: "@sama", imageUrl: null },
  nominationPath: "/podcasts/lex/guests/sam-altman-1",
  post: { url: "https://x.com/noraquinn/status/1", text: "Sam on Lex, please.", postedAt: "2026-09-02T14:12:00Z" },
  invitedAt: "2026-10-09T00:00:00Z",
  claimedAt: null,
  claimSource: null,
  champion: false,
  catalystNumber: 2,
  refCode: "noraq7k2",
  voteCount: 26,
  votesThisWeek: 11,
  votesSinceAsked: 26,
  fanTopicCount: 4,
  broughtCount: 0,
  goal: 30,
  recentVoters: [],
  ...over,
});

const card = (n: CatalystNomination) =>
  catalystCardData(
    { person: { profileId: "p", name: "Nora Quinn", handle: "@noraquinn", slug: "nora-quinn-1", imageUrl: null, bio: null, hasAccount: false }, nomination: n },
    "dlogos.xyz/c/noraquinn",
    "https://store/nora.jpg",
  );

describe("catalystCardData", () => {
  it("states votes, fan questions and the date they asked, before they champion it", () => {
    const data = card(nomination());
    expect(data.number).toBe("No. 002");
    expect(data.stats).toEqual([
      { value: "26", label: "votes" },
      { value: "4", label: "questions" },
      { value: "Sep 2", label: "asked" },
    ]);
    expect(data.quote).toBe("Sam on Lex, please.");
    expect(data.catalyst).toEqual({ name: "Nora Quinn", handle: "@noraquinn", imageUrl: "https://store/nora.jpg", slug: "nora-quinn-1" });
    expect(data.pageLabel).toBe("dlogos.xyz/c/noraquinn");
  });

  it("shows the votes they brought once they champion it and have brought some", () => {
    const data = card(nomination({ claimedAt: "2026-10-12T00:00:00Z", champion: true, broughtCount: 12 }));
    expect(data.stats[1]).toEqual({ value: "12", label: "via Nora", tone: "teal" });
  });

  it("drops the date with no post, and the quote with it", () => {
    const data = card(nomination({ post: null }));
    expect(data.quote).toBeNull();
    expect(data.stats.map((s) => s.label)).toEqual(["votes", "questions"]);
  });
});

describe("cutQuote", () => {
  it("keeps a short post whole", () => {
    expect(cutQuote("  short   and  sweet ")).toBe("short and sweet");
  });
  it("cuts a long one at a word and marks the cut", () => {
    const long = "word ".repeat(80).trim();
    const cut = cutQuote(long);
    expect(cut.length).toBeLessThanOrEqual(CARD_QUOTE_MAX);
    expect(cut.endsWith("…")).toBe(true);
    expect(cut).not.toMatch(/\s…$/);
  });
});
