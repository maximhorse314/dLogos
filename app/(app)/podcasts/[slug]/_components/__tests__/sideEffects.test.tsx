/** @jest-environment node */
const refreshEpisodeCatalog = jest.fn();
const afterQueue: Array<() => unknown> = [];
const loadPodcastPageModel = jest.fn();
const fetchSpy = jest.fn();

jest.mock("next/server", () => ({
  connection: async () => {},
  after: (fn: () => unknown) => afterQueue.push(fn),
}));
jest.mock("@/services/episodes", () => ({ refreshEpisodeCatalog: (...args: unknown[]) => refreshEpisodeCatalog(...args) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/opsRunner", () => ({ submitSeedingEnsure: jest.fn() }));
jest.mock("@/app/_shared/lib/seedMissingTaxonomy", () => ({ seedMissingTaxonomy: jest.fn() }));
jest.mock("../../_lib/firstWave", () => ({ startLiveReads: jest.fn() }));
jest.mock("@/app/_shared/share/ShareImageGate", () => ({ ShareImageGate: () => null }));
jest.mock("../../_lib/pageModel", () => ({ loadPodcastPageModel: (slug: string) => loadPodcastPageModel(slug) }));
// The regions file's render-only imports: not under test here.
jest.mock("../../_lib/sectionRegistry", () => ({ LIST_SKELETON_IDS: [], PodcastSectionList: () => null, emptySections: jest.fn() }));
jest.mock("../../_lib/pageData", () => ({ featuredEpisodeData: jest.fn() }));
jest.mock("../SectionNav", () => ({ PodcastNavBody: () => null }));
jest.mock("../hero/HeroSection", () => ({ HeroSection: () => null }));
jest.mock("../hero/PledgeSummaryLine", () => ({ PledgeSummaryLine: () => null }));
jest.mock("../PodcastJsonLd", () => ({ PodcastJsonLd: () => null }));
jest.mock("../PodcastWelcome", () => ({ PodcastWelcome: () => null }));
jest.mock("../SimilarPods", () => ({ SimilarPods: () => null }));
jest.mock("../islands/ActionHost", () => ({ ActionHost: () => null }));
jest.mock("../panel/PanelWidget", () => ({ PanelWidget: () => null }));
jest.mock("../skeletons", () => ({ PanelSkeleton: () => null, PledgeLineSkeleton: () => null }));
jest.mock("@/app/_shared/lib/viewer/slots", () => ({ ViewerSlot: () => null }));

import { SideEffectsRegion } from "../regions";

const model = (episodesVisible: boolean) => ({
  podcast: { id: "pod-1", slug: "the-show", categories: ["Science"], tags: ["physics"], page_config: { share_overrides: { seoDefaultVariant: "pdd" } } },
  visible: (id: string) => id === "episodes" && episodesVisible,
});

const params = Promise.resolve({ slug: "the-show" });

beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  global.fetch = fetchSpy as unknown as typeof fetch;
});

describe("podcast page SideEffectsRegion: the episode catalog sync", () => {
  it("calls services/episodes after the response, never the episodes route", async () => {
    loadPodcastPageModel.mockResolvedValueOnce(model(true));
    refreshEpisodeCatalog.mockResolvedValueOnce({ synced: 2 });
    await SideEffectsRegion({ params });
    expect(refreshEpisodeCatalog).not.toHaveBeenCalled();
    expect(afterQueue).toHaveLength(1);
    await afterQueue[0]();
    expect(refreshEpisodeCatalog).toHaveBeenCalledWith("db", { podcastId: "pod-1" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("renders the same when the sync fails, and logs the failure", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    loadPodcastPageModel.mockResolvedValueOnce(model(true));
    refreshEpisodeCatalog.mockRejectedValueOnce(new Error("feed down"));
    const element = await SideEffectsRegion({ params });
    expect(element).not.toBeNull();
    await expect(afterQueue[0]()).resolves.toBeNull();
    expect(log).toHaveBeenCalledWith("[podcast] episode catalog sync failed", expect.objectContaining({ slug: "the-show" }));
  });

  it("does not sync a show whose episodes section is hidden", async () => {
    loadPodcastPageModel.mockResolvedValueOnce(model(false));
    await SideEffectsRegion({ params });
    expect(afterQueue).toHaveLength(0);
  });
});

describe("podcast page SideEffectsRegion: the share-image gate", () => {
  it("asks for the show's stored card with its SEO default, per request", async () => {
    loadPodcastPageModel.mockResolvedValueOnce(model(false));
    const element = (await SideEffectsRegion({ params })) as { props: { pages: unknown[] } };
    expect(element.props.pages).toEqual([{ page: "podcast", ids: { podcast: "the-show" }, seoDefault: "pdd" }]);
  });
});
