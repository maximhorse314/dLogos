import { parseTweetId } from "@/lib/api/hub/tweetUrl";

/**
 * The id an admin pastes becomes `milestone_posts.tweet_id` forever, so the two
 * things pinned here are: a real link of any shape resolves, and anything that is
 * not a tweet link resolves to null rather than to a plausible-looking id.
 */
describe("parseTweetId", () => {
  const ID = "1234567890123456789";

  it.each([
    `https://x.com/dlogosxyz/status/${ID}`,
    `https://twitter.com/dlogosxyz/status/${ID}`,
    `https://mobile.twitter.com/dlogosxyz/status/${ID}?s=20`,
    `https://x.com/dlogosxyz/statuses/${ID}`,
    `https://x.com/dlogosxyz/status/${ID}/photo/1`,
    `  https://x.com/dlogosxyz/status/${ID}  `,
    ID,
  ])("reads the id out of %s", (input) => {
    expect(parseTweetId(input)).toBe(ID);
  });

  it.each(["", "   ", "https://x.com/dlogosxyz", "not a url", "https://x.com/status/42", "2026"])(
    "returns null for %s",
    (input) => {
      expect(parseTweetId(input)).toBeNull();
    },
  );

  // The profile segment is digits too on some links; the id must come from the
  // /status/ segment, never from the first run of digits in the string.
  it("does not take a digit run from elsewhere in the URL", () => {
    expect(parseTweetId("https://x.com/i/9876543210987654321/photo")).toBeNull();
  });
});
