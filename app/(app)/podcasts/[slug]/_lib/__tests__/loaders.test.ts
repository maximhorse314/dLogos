const cacheLife = jest.fn();
const getPodcastPageEntity = jest.fn();
const getPodcastPageBundle = jest.fn();

jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
jest.mock("@/db/client", () => ({ getDb: jest.fn(async () => ({})) }));
jest.mock("@/services/podcasts", () => ({
  getPodcastPageEntity: (...args: unknown[]) => getPodcastPageEntity(...args),
  getPodcastPageBundle: (...args: unknown[]) => getPodcastPageBundle(...args),
}));

import { loadOgPage, loadPodcast, loadPodcastGate } from "../loaders";

const GATE = {
  id: "pod-1",
  name: "The Show",
  slug: "the-show-abc123",
  description: "About the show",
  hero_title: null,
  hero_description: null,
  image_url: null,
  seo_image_url: null,
  categories: ["Science"],
  tags: ["physics"],
  host: "Ada Lovelace",
  social_links: [],
  page_config: null,
  feed_url: null,
  updated_at: "2026-10-09T00:00:00Z",
  author: { name: "Ada" },
  hosts: [{ id: "h1", profile_id: "p1", position: 0, name: "Ada Lovelace", slug: "ada-lovelace-1", x_handle: null, image_url: null }],
};

const ok = (data: unknown) => Promise.resolve(data);
/** The entity statement's answer: the gate and the og page facts. */
const entity = (gate: unknown, ogPage: unknown = null) => Promise.resolve({ gate, ogPage });
const fail = () => Promise.reject(new Error("connection reset"));

let n = 0;
const slug = () => `slug-${++n}`;

beforeEach(() => {
  jest.clearAllMocks();
  getPodcastPageEntity.mockReset();
  getPodcastPageBundle.mockReset();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});

describe("loadPodcastGate through the entity statement", () => {
  it("maps a hit to the page's Podcast and caches it in the entity tier", async () => {
    getPodcastPageEntity.mockImplementationOnce(() => entity(GATE));
    const result = await loadPodcastGate(slug());
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.podcast).toMatchObject({ id: "pod-1", name: "The Show", categories: ["Science"], tags: ["physics"], author: { name: "Ada" } });
    expect(result.podcast.hosts).toEqual(GATE.hosts);
    expect(cacheLife).toHaveBeenCalledWith("entity");
  });

  it("holds a miss briefly (refreshed after 30 s, kept the 5 minutes a prerender needs) and reports it missing", async () => {
    getPodcastPageEntity.mockImplementationOnce(() => entity(null));
    await expect(loadPodcastGate(slug())).resolves.toEqual({ kind: "missing" });
    expect(cacheLife).toHaveBeenCalledWith({ stale: 30, revalidate: 30, expire: 300 });
  });

  it("treats a failed read as unavailable, never a 404, and loadPodcast falls back to the bundle", async () => {
    getPodcastPageEntity.mockImplementation(fail);
    getPodcastPageBundle.mockImplementationOnce(() => ok({ podcast: { ...GATE, hosts: undefined } }));
    const s = slug();
    await expect(loadPodcastGate(s)).resolves.toEqual({ kind: "unavailable" });
    const podcast = await loadPodcast(s);
    expect(podcast?.id).toBe("pod-1");
    expect(getPodcastPageBundle).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ slug: s }));
    // Held seconds inside the cache (a per-request hole at build), never the entity tier.
    expect(cacheLife).toHaveBeenCalledWith("seconds");
    expect(cacheLife).not.toHaveBeenCalledWith("entity");
  });

  it("is a 404 when the gate and the bundle both fail", async () => {
    getPodcastPageEntity.mockImplementation(fail);
    getPodcastPageBundle.mockImplementation(fail);
    await expect(loadPodcast(slug())).resolves.toBeNull();
  });

  it("hands the og chain the entity statement's page facts, and nothing when it failed (the chain reads them)", async () => {
    const page = { ref: { page: "podcast", ids: { podcast: "the-show-abc123" } } };
    getPodcastPageEntity.mockImplementationOnce(() => entity(GATE, page));
    const s = slug();
    await expect(loadOgPage(s)).resolves.toEqual(page);
    expect(getPodcastPageEntity).toHaveBeenCalledTimes(1);
    getPodcastPageEntity.mockImplementation(fail);
    await expect(loadOgPage(slug())).resolves.toBeUndefined();
  });
});
