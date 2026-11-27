// The podcast index review's pure rules (services/podcastIndex). Its queries and decisions are tested
// on PGlite: services/__tests__/pglite/podcastIndexSpeakerReview.pglite.ts.
import { aliasKindFor, groupUnmatched, type ReviewRow } from "@/services/podcastIndex";

const row = (over: Partial<ReviewRow>): ReviewRow => ({
  id: "r1", podcast_id: "pod", podcast_name: "The Show", episode_id: "e1", episode_title: "Ep 1", published_at: "2026-10-10T00:00:00.000Z",
  label: "S1", name: "Bart Ehrman", name_norm: "bart ehrman", role: "guest", speaking_ms: 600_000, resolution: "unmatched",
  evidence: null, descriptor: null, candidates: null, identity: null, ...over,
});

describe("aliasKindFor", () => {
  it("a single name is a first name on this show", () => expect(aliasKindFor("Jamie", "Jamie Vernon")).toBe("first_name_on_show"));
  it("the profile's own full name is confirmed", () => expect(aliasKindFor("Dr. Jamie Vernon", "Jamie Vernon")).toBe("confirmed"));
  it("any other full name is a nickname", () => expect(aliasKindFor("Jim Vernon", "Jamie Vernon")).toBe("nickname"));
});

describe("groupUnmatched", () => {
  it("groups by show and name, most frequent first, at most five episodes each", () => {
    const rows = [
      row({ id: "a" }),
      ...Array.from({ length: 6 }, (_, i) => row({ id: `j${i}`, name: "Jamie", name_norm: "jamie", episode_id: `e${i}` })),
      row({ id: "b", episode_id: "e9" }),
      row({ id: "c", podcast_id: "other", episode_id: "e9" }),
    ];
    const groups = groupUnmatched(rows);
    expect(groups.map((g) => [g.podcast_id, g.name, g.rows, g.row_id, g.episodes.length])).toEqual([
      ["pod", "Jamie", 6, "j0", 5],
      ["pod", "Bart Ehrman", 2, "a", 2],
      ["other", "Bart Ehrman", 1, "c", 1],
    ]);
  });

  it("a group the web search found nobody for says so", () => {
    expect(groupUnmatched([row({ resolution: "not_found" })])[0].resolution).toBe("not_found");
  });
});
