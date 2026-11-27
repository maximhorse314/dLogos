/** @jest-environment node */
import type { Db } from "@/db/client";
import { recordFeedback, recordInquiry, recordPodcastSuggestion, recordSpeakerSuggestion } from "@/services/feedback";

/** A Db fake for `insert(...).values(...).returning(...)`: records the values, answers `rows` or throws. */
function fakeDb(outcome: { rows?: { id: string }[]; error?: Error }) {
  const values = jest.fn(() => ({
    returning: async () => {
      if (outcome.error) throw outcome.error;
      return outcome.rows ?? [];
    },
  }));
  return { db: { insert: jest.fn(() => ({ values })) } as unknown as Db, values };
}

afterEach(() => jest.restoreAllMocks());

describe("recordFeedback (core)", () => {
  it("inserts one row and returns its id", async () => {
    const { db, values } = fakeDb({ rows: [{ id: "f1" }] });
    const row = { profileId: "p1", rating: 4, comment: "Nice", metadata: { pageUrl: "/x" } };
    expect(await recordFeedback(db, row)).toEqual({ id: "f1" });
    expect(values).toHaveBeenCalledWith(row);
  });

  it("throws a failed insert raw, for callService to report", async () => {
    const { db } = fakeDb({ error: new Error("connection reset") });
    await expect(recordFeedback(db, { profileId: null, rating: 5, comment: null, metadata: {} })).rejects.toThrow("connection reset");
  });
});

describe("recordInquiry (variant)", () => {
  it("fixes the top rating and puts the kind and the sender's first IP in metadata", async () => {
    const { db, values } = fakeDb({ rows: [{ id: "f2" }] });
    const from = { profileId: null, pageUrl: "https://dlogos.xyz/sponsors", userAgent: "ua", ip: "1.2.3.4, 10.0.0.1" };
    expect(await recordInquiry(db, { kind: "sponsor_brief", comment: "Brief", from })).toEqual({ id: "f2", kind: "sponsor_brief" });
    expect(values).toHaveBeenCalledWith({
      profileId: null,
      rating: 5,
      comment: "Brief",
      metadata: { kind: "sponsor_brief", pageUrl: "https://dlogos.xyz/sponsors", userAgent: "ua", ip: "1.2.3.4" },
    });
  });
});

describe("the suggestion variants", () => {
  const from = { profileId: "p1", pageUrl: "https://dlogos.xyz/podcasts", userAgent: "ua", ip: "1.2.3.4" };

  it("store a podcast suggestion as an inquiry, whole in metadata", async () => {
    const { db, values } = fakeDb({ rows: [{ id: "f4" }] });
    const suggestion = { podcastName: "Pod", podcastUrl: "https://pod.test", reason: "Great" };
    expect(await recordPodcastSuggestion(db, { suggestion, from })).toEqual({ id: "f4", kind: "podcast_suggestion" });
    expect(values).toHaveBeenCalledWith({
      profileId: "p1",
      rating: 5,
      comment: "Podcast suggestion: Pod (https://pod.test). Reason: Great",
      metadata: { kind: "podcast_suggestion", pageUrl: from.pageUrl, userAgent: "ua", ip: "1.2.3.4", suggestion },
    });
  });

  it("store a speaker suggestion with its handles in one line", async () => {
    const { db, values } = fakeDb({ rows: [{ id: "f5" }] });
    await recordSpeakerSuggestion(db, { suggestion: { speakerName: "Ann", xHandle: "@ann", youtubeHandle: "annyt" }, from });
    expect(values).toHaveBeenCalledWith(expect.objectContaining({ comment: "Speaker suggestion: Ann [X: @ann • YouTube: annyt]. Reason: none given" }));
  });
});
