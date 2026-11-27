/** @jest-environment node */
const refreshEpisodeCatalog = jest.fn();
const afterQueue: Array<() => unknown> = [];
const loadEpisodePageModel = jest.fn();
const fetchSpy = jest.fn();

jest.mock("next/server", () => ({
  connection: async () => {},
  after: (fn: () => unknown) => afterQueue.push(fn),
}));
jest.mock("@/services/episodes", () => ({
  refreshEpisodeCatalog: (...args: unknown[]) => refreshEpisodeCatalog(...args),
  isSyncStale: (at: string | null) => !at || Date.now() - new Date(at).getTime() > 6 * 3600_000,
}));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("../../_lib/pageModel", () => ({
  decodeSegment: (s: string) => s,
  loadEpisodePageModel: (...args: unknown[]) => loadEpisodePageModel(...args),
  loadEpisodePage: jest.fn(),
}));
// The regions file's render-only imports: not under test here.
jest.mock("@/app/_shared/lib/viewer/slots", () => ({ ViewerSlot: () => null }));
jest.mock("@/app/_shared/sections/sectionNav/SectionNav", () => ({ NavStar: () => null, SectionNavBody: () => null, SectionNavFrame: () => null }));
jest.mock("@/app/_shared/sections/episode/EpisodeHero", () => ({ EpisodeHero: () => null }));
jest.mock("../../_lib/liveModel", () => ({ heroModel: jest.fn(), liveData: jest.fn() }));
jest.mock("../../_lib/firstWave", () => ({ startLiveReads: jest.fn() }));
jest.mock("../../_lib/metadata", () => ({ episodeJsonLd: jest.fn() }));
jest.mock("@/app/_shared/primitives/SectionSkeleton", () => ({ SectionFailed: () => null, skeletonTarget: () => ({}) }));
jest.mock("../../_lib/sectionRegistry", () => ({ EpisodeSectionColumn: () => null }));
jest.mock("../../_lib/skeletonFit", () => ({ contentFitVars: jest.fn(), entityFitVars: jest.fn(), EPISODE_FIT_ROOT: "x", EPISODE_FIT_IDS: { entity: "e", content: "c" } }));
jest.mock("../Rail", () => ({ EpisodeRail: () => null }));
jest.mock("../islands/ActionHost", () => ({ ActionHost: () => null }));
jest.mock("../primitives/delegated", () => ({ action: jest.fn(), dialog: jest.fn() }));

import { SideEffectsRegion } from "../regions";

const STALE = "2020-01-01T00:00:00Z";
const params = Promise.resolve({ slug: "the-show", episodeSlug: "ep-1" });
const model = (lastSyncedAt: string | null) => ({ catalog: { podcastId: "pod-1", lastSyncedAt } });

beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  global.fetch = fetchSpy as unknown as typeof fetch;
});

describe("episode page SideEffectsRegion: the stale-catalog refresh", () => {
  it("calls services/episodes after the response, never the episodes route", async () => {
    loadEpisodePageModel.mockResolvedValueOnce(model(STALE));
    refreshEpisodeCatalog.mockResolvedValueOnce(null);
    await expect(SideEffectsRegion({ params })).resolves.toBeNull();
    expect(afterQueue).toHaveLength(1);
    await afterQueue[0]();
    expect(refreshEpisodeCatalog).toHaveBeenCalledWith("db", { podcastId: "pod-1" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("a failed sync is logged, never thrown", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    loadEpisodePageModel.mockResolvedValueOnce(model(STALE));
    refreshEpisodeCatalog.mockRejectedValueOnce(new Error("feed down"));
    await expect(SideEffectsRegion({ params })).resolves.toBeNull();
    await expect(afterQueue[0]()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith("[episode] catalog sync failed", expect.objectContaining({ podcastId: "pod-1" }));
  });

  it("a fresh catalog schedules nothing", async () => {
    loadEpisodePageModel.mockResolvedValueOnce(model(new Date().toISOString()));
    await SideEffectsRegion({ params });
    expect(afterQueue).toHaveLength(0);
  });
});
