/** @jest-environment node */
import type { Client } from "@elastic/elasticsearch";
import type { Db } from "@/db/client";
import { rankPodcasts } from "@/services/discovery";
import {
  indexPodcast,
  indexSpeaker,
  isElasticsearchAvailable,
  searchPodcasts,
  searchSpeakers,
} from "@/services/search/elasticsearch";

jest.mock("@/services/discovery", () => ({ rankPodcasts: jest.fn() }));
const mockRank = rankPodcasts as jest.MockedFunction<typeof rankPodcasts>;
const db = {} as Db;

const hit = (id: string, score: number) => ({ _id: id, _score: score, _source: { id, name: `Show ${id}`, slug: id } });

/** An Elasticsearch fake: records each call and answers from the given responses. */
function fakeEs({ search = {}, msearch = {} }: { search?: unknown; msearch?: unknown } = {}) {
  const es = {
    index: jest.fn().mockResolvedValue({}),
    search: jest.fn().mockResolvedValue(search),
    msearch: jest.fn().mockResolvedValue(msearch),
  };
  return { es, client: es as unknown as Client };
}

/** The rerank's signature counts (the discovery ranking). */
const counts = (rows: Array<{ id: string; votes: number }>) => mockRank.mockResolvedValue(rows as never);

let warnSpy: jest.SpyInstance;
let logSpy: jest.SpyInstance;
beforeEach(() => {
  warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
  logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  warnSpy.mockRestore();
  logSpy.mockRestore();
});

describe("services/search/elasticsearch (injected client)", () => {
  it("is available exactly when a client is passed", () => {
    expect(isElasticsearchAvailable(null)).toBe(false);
    expect(isElasticsearchAvailable(fakeEs().client)).toBe(true);
  });

  it("indexes a podcast and a speaker on the client it is given", async () => {
    const { es, client } = fakeEs();

    await expect(
      indexPodcast(client, { id: "p1", name: "The Show", slug: "the-show", description: null, categories: [], image_url: null, total_episodes_count: 0 })
    ).resolves.toEqual({ success: true });
    await expect(indexSpeaker(client, { id: "s1", first_name: "Ada", last_name: "Lovelace", x_handle: "@ada" } as never)).resolves.toEqual({
      success: true,
    });

    expect(es.index).toHaveBeenCalledWith(expect.objectContaining({ index: "podcasts_active", id: "p1" }));
    expect(es.index).toHaveBeenCalledWith(
      expect.objectContaining({ index: "speakers_active", id: "s1", document: expect.objectContaining({ full_name: "Ada Lovelace" }) })
    );
  });

  it("skips indexing without a client", async () => {
    await expect(indexSpeaker(null, { id: "s1" } as never)).resolves.toEqual({ success: false, error: "Elasticsearch client not available" });
    expect(warnSpy).toHaveBeenCalledWith("[search] no Elasticsearch client: speaker not indexed", expect.anything());
  });

  it("throws on a search without a client", async () => {
    await expect(searchSpeakers(null, "ada")).rejects.toThrow("search_unavailable");
    await expect(searchPodcasts(null, db, "show")).rejects.toThrow("search_unavailable");
  });

  it("searches speakers on the injected client", async () => {
    const { es, client } = fakeEs({ search: { took: 3, hits: { total: { value: 1 }, hits: [{ _score: 9, _source: { id: "s1", slug: "ada", first_name: "Ada" } }] } } });

    const res = await searchSpeakers(client, "ada", { highlight: false, suggest: false });

    expect(es.search).toHaveBeenCalledTimes(1);
    expect(es.search).toHaveBeenCalledWith(expect.objectContaining({ index: "speakers_active" }));
    expect(res).toMatchObject({ total: 1, took: 3, speakers: [{ id: "s1", slug: "ada", first_name: "Ada" }] });
  });

  it("browses podcasts with one search and no signature read", async () => {
    const { es, client } = fakeEs({ search: { took: 2, hits: { total: { value: 1 }, hits: [hit("p1", 1)] } } });
    mockRank.mockClear();

    const res = await searchPodcasts(client, db, "", { suggest: false });

    expect(es.search).toHaveBeenCalledTimes(1);
    expect(mockRank).not.toHaveBeenCalled();
    expect(res.podcasts.map((p) => p.id)).toEqual(["p1"]);
  });

  it("reranks a query with the shows' signature counts (the discovery ranking)", async () => {
    // p-sig matches the text less than p-plain but carries 329 signatures (+72%), so it ranks first.
    const { es, client } = fakeEs({
      msearch: { responses: [{ took: 1, hits: { hits: [hit("p-sig", 10)] } }, { took: 1, hits: { total: { value: 1 }, hits: [hit("p-plain", 15)] } }] },
    });
    counts([{ id: "p-sig", votes: 329 }]);

    const res = await searchPodcasts(client, db, "show", { highlight: false, suggest: false });

    expect(mockRank).toHaveBeenCalledWith(db, { sort: "votes", limit: 500 });
    expect(es.msearch).toHaveBeenCalledTimes(1);
    expect(res.podcasts.map((p) => p.id)).toEqual(["p-sig", "p-plain"]);
  });
});
