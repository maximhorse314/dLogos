import { buildMomentPrompt } from "../buildMomentContext";
import type { NominationContext } from "../nominationContext";

const ctx: NominationContext = {
  podcastSlug: "jre", xHandle: "saylor", guestName: "Michael Saylor",
  podcastName: "The Joe Rogan Experience", guestImageUrl: null,
  podcastImageUrl: null, voteCount: 1200,
};

describe("buildMomentPrompt", () => {
  it("includes campaign facts and the moment summary", () => {
    const p = buildMomentPrompt("milestone", { threshold: 1000, current_count: 1200 }, ctx);
    expect(p).toContain("Michael Saylor");
    expect(p).toContain("The Joe Rogan Experience");
    expect(p).toContain("1000");
    expect(p).toContain("1200");
  });

  it("includes the comment text for comment moments", () => {
    const p = buildMomentPrompt("comment", { comment: "We need this!" }, ctx);
    expect(p).toContain("We need this!");
  });

  it("asks for one post and drops hashtags/JSON scaffolding", () => {
    const p = buildMomentPrompt("generic", { headline: "X", body: "Y" }, ctx);
    expect(p).toMatch(/write the post/i);
    expect(p).not.toMatch(/hashtag/i);
    expect(p).not.toMatch(/json/i);
  });
});
