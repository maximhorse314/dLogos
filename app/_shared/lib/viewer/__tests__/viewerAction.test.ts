/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders, cookies: async () => ({ toString: (): string => "" }) }));
jest.mock("next/server", () => ({ connection: async () => undefined }));
let identity: { profile_id: string; email: string } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => identity, identitySecondsLeft: () => (identity ? 3600 : 0) }));
jest.mock("@/lib/services/callService", () => ({ callService: async () => ({ data: null }) }));
jest.mock("../reads", () => ({ loadUnreadNotificationCount: async () => 0, viewerDisplay: () => ({}) }));
const loadSidebarFavorites = jest.fn();
jest.mock("../favorites", () => ({ loadSidebarFavorites: (...a: unknown[]) => loadSidebarFavorites(...a) }));

import { loadViewerAction } from "../actions";

let ipSeq = 0;
beforeEach(() => {
  identity = { profile_id: "p-1", email: "fan@example.com" };
  loadSidebarFavorites.mockReset().mockResolvedValue({ stamp: "s2", items: [] });
  requestHeaders = new Headers({ "x-forwarded-for": `61.0.0.${++ipSeq}` });
});

describe("loadViewerAction: the browser's kept favourites", () => {
  it("reads the favourites with the browser's stamp when the kept copy is this viewer's", async () => {
    const answer = await loadViewerAction({ favoritesOf: { profileId: "p-1", stamp: "s1" } });
    expect(answer.signedIn && (await answer.favorites)).toEqual({ stamp: "s2", items: [] });
    expect(loadSidebarFavorites).toHaveBeenCalledWith("p-1", "s1");
  });

  it("ignores another viewer's copy: the lists are read for the session's viewer", async () => {
    await loadViewerAction({ favoritesOf: { profileId: "p-other", stamp: "s1" } });
    expect(loadSidebarFavorites).toHaveBeenCalledWith("p-1", null);
  });

  it("without a kept copy (or signed out) claims nothing", async () => {
    await loadViewerAction();
    expect(loadSidebarFavorites).toHaveBeenCalledWith("p-1", null);
    identity = null;
    expect(await loadViewerAction({ favoritesOf: { profileId: "p-1", stamp: "s1" } })).toEqual({ signedIn: false });
    expect(loadSidebarFavorites).toHaveBeenCalledTimes(1);
  });
});
