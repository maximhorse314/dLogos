/** @jest-environment node */
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { getSearchClient } from "@/services/search/client";
import { searchPodcasts as searchPodcastsInEs, searchSpeakers as searchSpeakersInEs } from "@/services/search/elasticsearch";
import { searchPodcasts, searchSpeakers } from "@/services/search";

jest.mock("@/services/search/client", () => ({ getSearchClient: jest.fn() }));
jest.mock("@/services/search/elasticsearch", () => ({
  isElasticsearchAvailable: (es: unknown) => es !== null,
  searchPodcasts: jest.fn(),
  searchSpeakers: jest.fn(),
  indexPodcast: jest.fn(),
  indexSpeaker: jest.fn(),
}));

const mockClient = getSearchClient as jest.MockedFunction<typeof getSearchClient>;
const mockPodcastsEs = searchPodcastsInEs as jest.MockedFunction<typeof searchPodcastsInEs>;
const mockSpeakersEs = searchSpeakersInEs as jest.MockedFunction<typeof searchSpeakersInEs>;

/** A Drizzle stand-in that answers no rows and keeps the `where` it was given, rendered to SQL. */
function capturingDb() {
  const wheres: string[] = [];
  const chain = {
    from: () => chain,
    where: (w: SQL) => {
      wheres.push(new PgDialect().sqlToQuery(w).sql);
      return chain;
    },
    orderBy: () => chain,
    limit: () => Promise.resolve([]),
  };
  return { db: { select: () => chain } as unknown as Db, wheres };
}

let warnSpy: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => warnSpy.mockRestore());

describe("services/search database fallbacks (2026-10-29: no whole-table match where Elasticsearch runs)", () => {
  it("a failed Elasticsearch podcast search falls back to the exact, indexed name", async () => {
    mockClient.mockResolvedValue({} as never);
    mockPodcastsEs.mockRejectedValue(new Error("es down"));
    const { db, wheres } = capturingDb();
    await expect(searchPodcasts(db, { query: " Lex Fridman Podcast ", limit: 5 })).resolves.toEqual({ podcasts: [], total: 0, source: "database" });
    expect(wheres[0]).toContain("lower(\"podcasts\".\"name\") = lower($1)");
    expect(wheres[0]).not.toMatch(/ilike/i);
  });

  it("an empty Elasticsearch speaker answer falls back to the exact name or handle", async () => {
    mockClient.mockResolvedValue({} as never);
    mockSpeakersEs.mockResolvedValue({ speakers: [] } as never);
    const { db, wheres } = capturingDb();
    await expect(searchSpeakers(db, { name: "Ada Lovelace", limit: 5 })).resolves.toEqual({ profiles: [], source: null });
    expect(wheres[0]).toContain("lower(\"profiles\".\"first_name\") = lower(");
    expect(wheres[0]).toContain("lower(\"profiles\".\"last_name\") = lower(");
    expect(wheres[0]).not.toMatch(/ilike/i);

    await searchSpeakers(db, { xHandle: "@ada", limit: 5 });
    expect(wheres[1]).toContain("\"profiles\".\"x_handle\" in ($");
    expect(wheres[1]).not.toMatch(/ilike/i);
  });

  it("with no search engine built, the fallbacks are the same exact match", async () => {
    mockClient.mockResolvedValue(null);
    const { db, wheres } = capturingDb();
    await searchPodcasts(db, { query: "lex", limit: 5 });
    await searchSpeakers(db, { name: "ada", limit: 5 });
    expect(wheres[0]).toContain("lower(\"podcasts\".\"name\") = lower(");
    expect(wheres[1]).toContain("lower(\"profiles\".\"first_name\") = lower(");
    expect(wheres.join(" ")).not.toMatch(/ilike/i);
  });
});
