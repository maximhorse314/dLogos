const cacheLife = jest.fn();
const read = jest.fn();

jest.mock("next/cache", () => ({ cacheLife: (profile: unknown) => cacheLife(profile) }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/nominations", () => ({
  // The entity statement: the core and the og:image page facts.
  getNominationPageEntity: () => read("core").then((core: unknown) => ({ core, og: null })),
  getNominationPageContent: () => read("content"),
}));
jest.mock("@/services/pledges", () => ({ findBeneficiariesBySlug: jest.fn(), getNominationPagePledging: jest.fn(), getPublicPledgeStats: jest.fn() }));

const failed = new Error("connection lost");
/** A core that reads: the content bundles take the pair's ids from it. */
const CORE = {
  podcast: { id: "p1", slug: "lex", image_url: null, page_config: null },
  nominee: { id: "n1", slug: "sam-altman-d3a002", x_handle: null },
  nomination: { nominee: { id: "n1" } },
  sections: { shape: true, featured_videos: true },
  money_flag_gates: { boosted: true, pledged: false },
};
/** Every read fails but the core's. */
const onlyCoreReads = (kind: string) => (kind === "core" ? Promise.resolve(CORE) : Promise.reject(failed));

import { MISS_LIFE } from "@/app/_shared/lib/nullOnFailure";
import { loadNominationCore, loadNominationDiscovery, loadNominationSections } from "../loaders";

/**
 * The nomination page's cached reads: a failed read is held for seconds inside the cache (at build,
 * a per-request hole), then becomes the loader's designed failure outside it: the empty shape for a
 * section, the region's error boundary (a throw) for the core, never a 404.
 */
describe("the nomination page's cached reads on a failed read", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    read.mockRejectedValue(failed);
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(console, "log").mockImplementation(() => {});
  });

  it("degrades the discovery to no cards and holds it for seconds", async () => {
    read.mockImplementation(onlyCoreReads);
    await expect(loadNominationDiscovery("lex", "sam-altman-d3a002")).resolves.toEqual({ otherNominees: [], crossPodcastVotes: [] });
    expect(cacheLife).toHaveBeenCalledWith("content");
    expect(cacheLife).toHaveBeenCalledWith("seconds");
  });

  it("degrades the sections to empty lists and holds them for seconds", async () => {
    read.mockImplementation(onlyCoreReads);
    const sections = await loadNominationSections("lex", "sam-altman-d3a002");
    expect(sections.topics).toEqual([]);
    expect(sections.totalSignatures).toBe(0);
    expect(cacheLife).toHaveBeenCalledWith("seconds");
  });

  it("throws for the core outside the cache, never a null that would 404", async () => {
    await expect(loadNominationCore("lex", "sam-altman-d3a002")).rejects.toThrow("[nomination] core failed");
    expect(cacheLife).toHaveBeenCalledWith("seconds");
    expect(cacheLife).not.toHaveBeenCalledWith("entity");
  });

  it("returns null for a genuine miss (a 404), held for MISS_LIFE (not seconds: a prerender keeps it)", async () => {
    read.mockResolvedValue(null);
    await expect(loadNominationCore("lex", "nobody-000000")).resolves.toBeNull();
    expect(cacheLife).toHaveBeenCalledWith(MISS_LIFE);
    expect(cacheLife).not.toHaveBeenCalledWith("seconds");
  });
});
