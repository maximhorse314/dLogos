/** @jest-environment node */
/**
 * The share-image actions: identities only (slugs, a fan's profile slug, a param), validated
 * against the registry, rate-limited, fire and forget (each returns the image's URL at once and
 * asks for the draw after the response); the hub's need hub access and name the page by its slugs.
 */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: Array<() => unknown> = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => void afterQueue.push(task) }));
let viewer: { profile_id: string; email: string; x_handle: null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => viewer }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const requestShareImages = jest.fn(async (_db: unknown, input: { requests: unknown[] }) =>
  input.requests.map(() => ({ request: { image: "x" }, url: "https://sb.test/x.jpg", token: "gh" })),
);
const composerCard = jest.fn((..._a: unknown[]) => ({
  url: "https://sb.test/share/hub/composer/podcast/jre/podcast.leaderboard.light.jpg",
  job: { request: {}, compose: true, force: true },
}));
const shareImageRefByIds = jest.fn(async (_db: unknown, ids: { kind: string }) =>
  ids.kind === "podcast" ? { page: "podcast", ids: { podcast: "jre" } } : { page: "nomination", ids: { podcast: "jre", person: "michael-saylor" } },
);
jest.mock("@/services/shareCards", () => ({
  requestShareImages: (...a: [unknown, { requests: unknown[] }]) => requestShareImages(...a),
  composerCard: (...a: unknown[]) => composerCard(...a),
  shareImageRefByIds: (...a: [unknown, { kind: string }]) => shareImageRefByIds(...a),
}));
const drawDue = jest.fn(async (..._a: unknown[]) => undefined);
const fireDraws = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock("../draws", () => ({ drawDue: (...a: unknown[]) => drawDue(...a), fireDraws: (...a: unknown[]) => fireDraws(...a) }));
const hubViewer = jest.fn(async (..._a: unknown[]): Promise<unknown> => "admin");
jest.mock("@/app/_shared/lib/hubViewer", () => ({ loadHubViewer: (...a: unknown[]) => hubViewer(...a) }));

import { composeShareCardAction, regenerateShareImageAction, shareImageAction } from "../shareImageActions";

const nom = { page: "nomination" as const, ids: { podcast: "jre", person: "michael-saylor" } };
const HUB = { kind: "nomination" as const, podcastId: "11111111-1111-4111-8111-111111111111", profileId: "22222222-2222-4222-8222-222222222222" };

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  viewer = { profile_id: "p1", email: "jo@x.com", x_handle: null };
  requestHeaders = new Headers({ "x-forwarded-for": `40.0.0.${++ipSeq}` });
});

describe("shareImageAction", () => {
  it("returns the image's URL and ?t= at once, and asks for the draw after the response", async () => {
    const res = await shareImageAction({ ref: nom, image: "nomination.hype" });
    expect(res).toMatchObject({ success: true, data: { url: "https://sb.test/x.jpg", token: "gh" } });
    expect(requestShareImages).toHaveBeenCalledWith("db", { requests: [{ ref: nom, image: "nomination.hype" }], viewerProfileId: "p1" });
    expect(drawDue).not.toHaveBeenCalled();
    await afterQueue[0]();
    expect(drawDue).toHaveBeenCalledWith([{ request: { image: "x" }, url: "https://sb.test/x.jpg", token: "gh" }]);
  });

  it("passes no viewer when signed out (an owner-only fan card then resolves to nothing)", async () => {
    viewer = null;
    await shareImageAction({ ref: nom, image: "nomination.pledge-cause", fan: "maya-chen" });
    expect(requestShareImages.mock.calls[0][1]).toMatchObject({ viewerProfileId: null });
  });

  it("refuses an entry of another page, a preview entry, an unknown key, extra fields (facts) and a handle", async () => {
    for (const bad of [
      { ref: nom, image: "podcast.default" },
      { ref: nom, image: "nomination.voices" },
      { ref: nom, image: "nomination.nope" },
      { ref: nom, image: "nomination.hype", facts: { votes: 1e9 } },
      { ref: { page: "nomination", ids: { podcast: "../x", person: "y" } }, image: "nomination.hype" },
      { ref: { page: "nomination", ids: { podcast: "jre", person: "@saylor" } }, image: "nomination.hype" },
      { ref: nom, image: "nomination.voter", fan: "Not A Slug!" },
    ]) {
      expect(await shareImageAction(bad as never)).toMatchObject({ success: false, error: "invalid_input", message: "That isn't an image this page has." });
    }
    expect(requestShareImages).not.toHaveBeenCalled();
  });

  it("is rate-limited", async () => {
    requestHeaders = new Headers({ "x-forwarded-for": "40.9.9.9" });
    for (let i = 0; i < 60; i++) await shareImageAction({ ref: nom, image: "nomination.hype" });
    expect(await shareImageAction({ ref: nom, image: "nomination.hype" })).toMatchObject({ success: false, error: "rate_limited" });
  });

  it("says when there is no image to make (a missing page, a fan who is not the viewer)", async () => {
    requestShareImages.mockResolvedValueOnce([null] as never);
    expect(await shareImageAction({ ref: nom, image: "nomination.voter", fan: "zz99" })).toMatchObject({ success: false, error: "not_found" });
    expect(afterQueue).toHaveLength(0);
  });
});

describe("the hub's actions", () => {
  it("regenerate forces one stored image of the page, named by its slugs, for hub viewers only", async () => {
    const res = await regenerateShareImageAction(HUB, "nomination.hype", "dark");
    expect(res).toMatchObject({ success: true, data: { url: "https://sb.test/x.jpg" }, message: "Redrawing the card." });
    expect(requestShareImages).toHaveBeenCalledWith("db", { requests: [{ ref: nom, image: "nomination.hype", theme: "dark" }] });
    await afterQueue[0]();
    expect(drawDue.mock.calls[0][1]).toEqual({ force: true });
    expect(hubViewer).toHaveBeenCalledWith("jo@x.com", HUB.podcastId);
    hubViewer.mockResolvedValueOnce(null);
    expect(await regenerateShareImageAction(HUB, "nomination.hype")).toMatchObject({
      success: false,
      error: "forbidden",
      message: "This account can't manage this page.",
    });
  });

  it("regenerate refuses a preview entry, a fan entry and another page's entry", async () => {
    expect(await regenerateShareImageAction(HUB, "nomination.voices")).toMatchObject({ error: "invalid_input" });
    expect(await regenerateShareImageAction(HUB, "nomination.voter")).toMatchObject({ error: "invalid_input" });
    expect(await regenerateShareImageAction(HUB, "podcast.default")).toMatchObject({ error: "invalid_input" });
    expect(requestShareImages).not.toHaveBeenCalled();
  });

  it("compose draws any entry of the page at its composer address and returns its URL", async () => {
    const res = await composeShareCardAction({ kind: "podcast", podcastId: HUB.podcastId }, "podcast.leaderboard");
    expect(res).toMatchObject({ success: true, data: { url: expect.stringContaining("/share/hub/composer/podcast/jre/") } });
    expect(composerCard).toHaveBeenCalledWith({ page: "podcast", ids: { podcast: "jre" } }, "podcast.leaderboard", "light");
    await afterQueue[0]();
    expect(fireDraws).toHaveBeenCalledWith([{ request: {}, compose: true, force: true }]);
  });
});
