/** @jest-environment node */
import { loadPairCatalysts, loadPlayRoom, loadPriorVotes, lookupSpinSlugs } from "../actions";

let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => identity }));
const listPublicSignatures = jest.fn();
const listViewerVotes = jest.fn();
jest.mock("@/services/votes", () => ({
  listPublicSignatures: (...a: unknown[]) => listPublicSignatures(...a),
  listViewerVotes: (...a: unknown[]) => listViewerVotes(...a),
  pairKey: (p: { podcastId: string; nomineeProfileId: string }) => `${p.podcastId}:${p.nomineeProfileId}`,
}));
const pairCount = jest.fn();
const resolvePair = jest.fn();
jest.mock("@/services/nominations", () => ({
  getNominationCounts: (...a: unknown[]) => pairCount(...a),
  resolvePair: (...a: unknown[]) => resolvePair(...a),
}));
const lookup = { person: jest.fn(), show: jest.fn() };
jest.mock("@/services/spin/lookup", () => ({
  findSpinPerson: (...a: unknown[]) => lookup.person(...a),
  findSpinShow: (...a: unknown[]) => lookup.show(...a),
}));
const entities = { catalysts: jest.fn() };
jest.mock("@/app/_shared/lib/pairEntities", () => ({
  loadCatalystsOfPair: (...a: unknown[]) => entities.catalysts(...a),
}));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const serviceRole = jest.fn(() => "service-role");
jest.mock("@/services/backendAuthService", () => ({ createBackendSupabaseClient: () => "anon", createBackendServiceRoleClient: () => serviceRole() }));
let identity: { profile_id: string; email: string } | null = null;
jest.mock("@/app/_shared/lib/viewer/session", () => ({ readSessionViewer: async () => ({ identity }) }));
let limited = false;
const overLimit = jest.fn(async (..._a: unknown[]) => limited);
jest.mock("@/app/_shared/lib/actionGuards", () => ({ overLimit: (...a: unknown[]) => overLimit(...a), RATE_LIMITED: "Too many requests." }));

const POD = "10000000-0000-4000-8000-000000000001";

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  limited = false;
  identity = null;
  requestHeaders = new Headers({ "x-forwarded-for": `60.0.0.${++ipSeq}` });
});

describe("loadPlayRoom", () => {
  it("rejects a nominee that is not a slug", async () => {
    expect(await loadPlayRoom({ podcastId: POD, nominee: "../x" })).toMatchObject({ success: false, error: "invalid_input" });
  });

  const listing = {
    rows: [{ id: "s1", displayName: "Ada", comment: "Yes", signer: { id: "p1", slug: "ada", xHandle: null, imageUrl: "a.png" } }],
    nextCursor: null,
    total: 4,
    nomineeProfileId: "nominee-1",
  };

  it("builds the room from the public listing, faces from the signer's photo, and counts every signature", async () => {
    listPublicSignatures.mockResolvedValue(listing);
    pairCount.mockResolvedValue({ signatureCount: 9 });
    const result = await loadPlayRoom({ podcastId: POD, nominee: "michael-saylor" });
    expect(result.success).toBe(true);
    // 9: the pair's every signature (private ones counted, never named); the listing's 4 are its public rows.
    expect(result.data).toMatchObject({ count: 9, faces: [{ id: "s1", name: "Ada", imageUrl: "a.png" }], comments: [{ text: "Yes" }] });
    expect(pairCount).toHaveBeenCalledWith("db", { podcastId: POD, nomineeProfileId: "nominee-1" });
    expect(listPublicSignatures).toHaveBeenCalledWith("db", { podcastId: POD, nominee: "michael-saylor", limit: 30 });
  });

  it("falls back to the listing's total when the count can't be read", async () => {
    listPublicSignatures.mockResolvedValue(listing);
    pairCount.mockRejectedValue(new Error("down"));
    jest.spyOn(console, "error").mockImplementation(() => {});
    expect(await loadPlayRoom({ podcastId: POD, nominee: "michael-saylor" })).toMatchObject({ success: true, data: { count: 4 } });
    expect(console.error).toHaveBeenCalledWith("[play] room count failed", expect.anything());
  });

  it("is an empty room for a nominee nobody goes by", async () => {
    listPublicSignatures.mockResolvedValue(null);
    expect(await loadPlayRoom({ podcastId: POD, nominee: "nobody" })).toMatchObject({ success: true, data: { count: 0, faces: [] } });
  });
});

describe("loadPriorVotes", () => {
  const pairs = [{ podcast_id: POD, nominee_profile_id: POD }];
  const asked = [{ podcastId: POD, nomineeProfileId: POD }];

  it("answers sign_in without a session, and reads nothing", async () => {
    expect(await loadPriorVotes(pairs)).toMatchObject({ success: false, error: "sign_in" });
    expect(listViewerVotes).not.toHaveBeenCalled();
  });

  it("reads the session's own votes, private ones included", async () => {
    identity = { profile_id: "p", email: "fan@example.com" };
    listViewerVotes.mockResolvedValue({ voted: [`${POD}:${POD}`] });
    expect(await loadPriorVotes(pairs)).toMatchObject({ success: true, data: { statuses: { [`${POD}:${POD}`]: true } } });
    expect(listViewerVotes).toHaveBeenCalledWith("db", { viewer: { profileId: "p", email: "fan@example.com" }, pairs: asked });
  });

  it("never takes an identity from the browser", async () => {
    identity = { profile_id: "p", email: "fan@example.com" };
    listViewerVotes.mockResolvedValue({ voted: [] });
    await loadPriorVotes([{ ...pairs[0], email: "victim@example.com", profileId: "victim", signer_id: "victim" }]);
    expect(listViewerVotes).toHaveBeenCalledWith("db", { viewer: { profileId: "p", email: "fan@example.com" }, pairs: asked });
  });

  it("refuses a pair named by handle", async () => {
    identity = { profile_id: "p", email: "fan@example.com" };
    expect(await loadPriorVotes([{ podcast_id: POD, x_handle: "@ada" }])).toMatchObject({ success: false, error: "invalid_input" });
  });
});

describe("lookupSpinSlugs", () => {
  it("answers null for a slug dLogos does not have and leaves out one whose read failed", async () => {
    lookup.person.mockImplementation(async (_c: unknown, slug: string) => (slug === "ada" ? { slug: "ada" } : null));
    lookup.show.mockRejectedValue(new Error("down"));
    const logged = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await lookupSpinSlugs({ speakers: ["ada", "ghost"], shows: ["jre"] });
    expect(result).toMatchObject({ success: true, data: { speakers: { ada: { slug: "ada" }, ghost: null }, shows: {} }, error: null });
    // The failed read is reported by callService, never answered as "not on dLogos".
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  it("refuses a malformed request in the envelope", async () => {
    expect(await lookupSpinSlugs({ speakers: ["Not A Slug"], shows: [] })).toMatchObject({ success: false, error: "invalid_input", message: "Those picks couldn't be read." });
  });
});

describe("loadPairCatalysts", () => {
  it("reads the pair's catalysts, and none for a pair that is not on dLogos", async () => {
    resolvePair.mockResolvedValueOnce({ podcastId: POD, nomineeProfileId: "n" });
    entities.catalysts.mockResolvedValue([{ id: "c" }]);
    expect(await loadPairCatalysts({ podcast: "jre", guest: "ada" })).toMatchObject({ success: true, data: [{ id: "c" }] });
    expect(resolvePair).toHaveBeenCalledWith("db", { podcastSlug: "jre", nominee: "ada" });
    expect(entities.catalysts).toHaveBeenCalledWith(POD, "n");
    resolvePair.mockResolvedValueOnce(null);
    expect(await loadPairCatalysts({ podcast: "jre", guest: "ghost" })).toMatchObject({ success: true, data: [] });
  });
});
