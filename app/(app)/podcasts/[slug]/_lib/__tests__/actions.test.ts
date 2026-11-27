/** @jest-environment node */
import { loadNomineeVoters, loadTopicSuggestions } from "../actions";

let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const list = jest.fn();
jest.mock("@/services/votes", () => ({ listPublicSignatures: (...a: unknown[]) => list(...a) }));
const autoseed = jest.fn();
jest.mock("@/services/seeding", () => ({ autoseedMissing: (...a: unknown[]) => autoseed(...a) }));
const afterQueue: Array<() => unknown> = [];
jest.mock("next/server", () => ({ after: (fn: () => unknown) => afterQueue.push(fn) }));
jest.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "198.51.100.7" }) }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const submitSeedingEnsure = jest.fn(async () => ({ jobId: "j", deduped: false }));
jest.mock("@/services/opsRunner", () => ({ submitSeedingEnsure: (...a: unknown[]) => submitSeedingEnsure(...(a as [])) }));
let hitAllowed = true;
jest.mock("@/lib/rateLimit/store", () => ({ rateLimitStore: { hit: async () => hitAllowed } }));
jest.mock("@/services/podcasts", () => ({}));
let identity: { profile_id: string; email: string } | null = null;
jest.mock("@/app/_shared/lib/viewer/session", () => ({ readSessionViewer: async () => ({ identity }) }));
const PODCAST = "10000000-0000-4000-8000-000000000001";

let ipSeq = 0;
beforeEach(() => {
  identity = null;
  jest.clearAllMocks();
  requestHeaders = new Headers({ "x-forwarded-for": `70.0.0.${++ipSeq}` });
});

describe("loadNomineeVoters", () => {
  it("rejects a bad podcast id or cursor", async () => {
    expect(await loadNomineeVoters({ podcastId: "x", handle: "ada", cursor: null })).toMatchObject({ success: false, error: "invalid_input", message: "We couldn't load the voters." });
    expect(await loadNomineeVoters({ podcastId: PODCAST, handle: "ada", cursor: "x".repeat(300) })).toMatchObject({ success: false, error: "invalid_input" });
    expect(list).not.toHaveBeenCalled();
  });

  it("reads public voters only, 30 a page, the first page counted, projected for the dialog", async () => {
    list.mockResolvedValueOnce({
      rows: [{ id: "s1", displayName: "Ada L.", firstName: "Ada", lastName: "Lovelace", comment: "Yes", isPublic: true, isFeatured: false, signatureNumber: 1, createdAt: "2026-10-01", source: "x", contentUrl: "https://x.com/a/status/1", signer: { id: "p1", slug: "ada", xHandle: "@ada", imageUrl: "a.png" } }],
      nextCursor: "next",
      total: 31,
      nomineeProfileId: "n1",
    });
    expect(await loadNomineeVoters({ podcastId: PODCAST, handle: "ada", cursor: null })).toEqual({
      success: true,
      data: {
        voters: [{ id: "s1", displayName: "Ada L.", comment: "Yes", createdAt: "2026-10-01", source: "x", contentUrl: "https://x.com/a/status/1", signer: { slug: "ada", xHandle: "@ada", imageUrl: "a.png" } }],
        nextCursor: "next",
        total: 31,
      },
      message: undefined,
      error: null,
    });
    expect(list).toHaveBeenCalledWith("db", { podcastId: PODCAST, nominee: "ada", cursor: null, limit: 30 });
  });

  it("an unknown nominee is an empty list", async () => {
    list.mockResolvedValueOnce(null);
    expect(await loadNomineeVoters({ podcastId: PODCAST, handle: "nobody", cursor: null })).toMatchObject({ success: true, data: { voters: [], nextCursor: null } });
  });
});

describe("loadTopicSuggestions", () => {
  beforeEach(() => {
    hitAllowed = true;
    afterQueue.length = 0;
  });

  it("rejects a podcast id that is not one", async () => {
    expect(await loadTopicSuggestions("jre")).toMatchObject({ success: false, error: "invalid_input", message: "We couldn't load suggestions." });
    expect(autoseed).not.toHaveBeenCalled();
  });

  it("keeps the autoseed route's limit", async () => {
    hitAllowed = false;
    expect(await loadTopicSuggestions(PODCAST)).toMatchObject({ success: false, error: "rate_limited" });
    expect(autoseed).not.toHaveBeenCalled();
  });

  it("returns the show's AI suggestions and asks ops-runner for what is missing, after the response", async () => {
    const suggestions = [{ text: "Why now?", type: "question" }];
    const seed = { scopes: ["podcast"], podcast_id: PODCAST, sections: ["categories"] };
    autoseed.mockResolvedValueOnce({ suggestions, alreadySeeded: true, seed });
    expect(await loadTopicSuggestions(PODCAST)).toEqual({ success: true, data: { suggestions }, message: "Preparing missing content.", error: null });
    expect(autoseed).toHaveBeenCalledWith("db", { podcastId: PODCAST });
    expect(submitSeedingEnsure).not.toHaveBeenCalled();
    await afterQueue[0]();
    expect(submitSeedingEnsure).toHaveBeenCalledWith(seed);
  });
});
