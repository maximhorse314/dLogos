/** @jest-environment node */
const postToFeedbackChannel = jest.fn(async () => true);
jest.mock("@/services/feedback", () => ({ postToFeedbackChannel: (...a: unknown[]) => postToFeedbackChannel(...(a as [])) }));

import { postCommentReport } from "@/services/episodes";

describe("postCommentReport", () => {
  it("sends the moderation ping through the one feedback-channel poster", async () => {
    const report = { isNew: true, commentId: "c1", content: "Spam", authorName: "Ann Test", episodeTitle: "Ep 1", episodePath: "/podcasts/p/episodes/e" };
    expect(await postCommentReport(report, { reason: "spam", siteUrl: "https://dlogos.xyz" })).toBe(true);
    expect(postToFeedbackChannel).toHaveBeenCalledWith(
      "🚩 Episode comment reported\nEpisode: Ep 1 (https://dlogos.xyz/podcasts/p/episodes/e#discussion)\nAuthor: Ann Test\nComment: \"Spam\"\nReason: spam\nComment ID: c1",
    );
  });
});
