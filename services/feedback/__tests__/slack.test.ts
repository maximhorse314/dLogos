/** @jest-environment node */
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: () => false }));

import { postFeedback, postInquiry, postToFeedbackChannel } from "@/services/feedback";

const fetchMock = jest.fn();
const ENV = { ...process.env };
const meta = { profileId: null, pageUrl: "https://dlogos.xyz/x", ip: "1.2.3.4, 10.0.0.1", userAgent: "jest", user: null };

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
  process.env = { ...ENV, SLACK_FEEDBACK_WEBHOOK: "https://hooks.slack.test/x" };
});
afterAll(() => {
  process.env = ENV;
});

const sentBlocks = () => JSON.parse(fetchMock.mock.calls[0][1].body).blocks as Array<Record<string, unknown>>;

describe("postFeedback attachments", () => {
  it("shows images inline and links everything else, never using the uploader's file names", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    await postFeedback(5, "See screenshot", meta, [
      { url: "https://s/a.png", mime: "image/png" },
      { url: "https://s/b.pdf", mime: "application/pdf" },
    ]);
    const blocks = sentBlocks();
    expect(blocks).toContainEqual({ type: "image", image_url: "https://s/a.png", alt_text: "Attachment 1" });
    expect(JSON.stringify(blocks)).toContain("<https://s/b.pdf|File 1>");
  });

  it("posts the same message as before when there are none", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    await postFeedback(5, "Plain", meta);
    expect(sentBlocks().some((b) => b.type === "image")).toBe(false);
    expect(JSON.stringify(sentBlocks())).not.toContain("Other attachments");
  });
});

describe("the message frame", () => {
  it("escapes the visitor's text, names an anonymous sender and keeps only the client IP", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    await postInquiry("podcast_claim", "Hi <!channel>", meta);
    const text = JSON.stringify(sentBlocks());
    expect(text).toContain("Hi &lt;!channel&gt;");
    expect(text).toContain("*User:* Anonymous visitor");
    expect(text).toContain("1.2.3.4");
    expect(text).not.toContain("10.0.0.1");
  });

  it("falls back to plain text when Slack rejects the blocks, and never throws", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400 }).mockResolvedValueOnce({ ok: true });
    expect(await postFeedback(4, "x", meta)).toBe(true);
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await postFeedback(4, "x", meta)).toBe(false);
  });
});

describe("postToFeedbackChannel", () => {
  it("posts plain text, escaped, through the same webhook", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    expect(await postToFeedbackChannel("Comment reported <!here>")).toBe(true);
    expect(JSON.stringify(sentBlocks())).toContain("Comment reported &lt;!here&gt;");
  });
});
