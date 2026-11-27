/** @jest-environment node */
import { DemoStore } from "../store";
import { demoSearchPodcasts, demoSearchSpeakers } from "../boundaries/elasticsearch";

// The boundary reads the process-global store (getDemoStore), so seed that.
import { getDemoStore } from "../store";

function seed() {
  const store: DemoStore = getDemoStore();
  store.seed({
    podcasts: [
      { id: "p1", name: "The Joe Rogan Experience", description: "long form", host: "Joe Rogan", slug: "jre" },
      { id: "p2", name: "Acquired", description: "company stories", host: "Ben & David", slug: "acq" },
      { id: "p3", name: "Lex Fridman Podcast", description: "AI and love", host: "Lex", slug: "lex" },
    ],
    profiles: [
      { id: "s1", first_name: "John", last_name: "Carmack", x_handle: "@id_aa_carmack", profile_type: "reserved", node_type: "kol" },
      { id: "s2", first_name: "Maya", last_name: "Chen", x_handle: "@mayabuilds", profile_type: "user", node_type: null },
      { id: "s3", first_name: "Sam", last_name: "Altman", x_handle: "@sama", profile_type: "reserved", node_type: "kol" },
    ],
  });
}

beforeEach(seed);

describe("demoSearchPodcasts", () => {
  it("token-matches name (case-insensitive)", () => {
    expect(demoSearchPodcasts("rogan").podcasts.map((p) => p.slug)).toEqual(["jre"]);
    expect(demoSearchPodcasts("ACQUIRED").total).toBe(1);
  });
  it("matches across name + description + host", () => {
    expect(demoSearchPodcasts("lex").podcasts).toHaveLength(1);
    expect(demoSearchPodcasts("company").podcasts[0].slug).toBe("acq"); // description hit
  });
  it("every token must appear (AND semantics)", () => {
    expect(demoSearchPodcasts("joe rogan").total).toBe(1);
    expect(demoSearchPodcasts("joe acquired").total).toBe(0);
  });
  it("empty query returns nothing, not everything", () => {
    expect(demoSearchPodcasts("").total).toBe(0);
  });
  it("paginates", () => {
    const r = demoSearchPodcasts("podcast experience", { page: 0, size: 1 });
    expect(r.podcasts.length).toBeLessThanOrEqual(1);
  });
});

describe("demoSearchSpeakers", () => {
  it("matches reserved/kol profiles by name or handle", () => {
    expect(demoSearchSpeakers("carmack").speakers.map((s) => s.id)).toEqual(["s1"]);
    expect(demoSearchSpeakers("sama").speakers[0].id).toBe("s3");
  });
  it("excludes plain users (only reserved or kol)", () => {
    // Maya is profile_type user + node_type null -> not a speaker
    expect(demoSearchSpeakers("maya").total).toBe(0);
  });
  it("is_kol filter narrows to kol node_type", () => {
    expect(demoSearchSpeakers("altman", { is_kol: true }).total).toBe(1);
  });
});

describe("the search service in demo mode (factory + injected client)", () => {
  beforeEach(() => {
    process.env.DEMO_MODE = "1";
  });
  afterEach(() => {
    delete process.env.DEMO_MODE;
  });

  it("has no real client, reports available, and serves search from the store", async () => {
    const { getSearchClient } = await import("@/services/search/client");
    const { indexSpeaker, isElasticsearchAvailable, searchPodcasts, searchSpeakers } = await import("@/services/search/elasticsearch");
    const es = await getSearchClient();

    expect(es).toBeNull();
    expect(isElasticsearchAvailable(es)).toBe(true);
    expect((await searchPodcasts(es, {} as never, "rogan")).podcasts.map((p) => p.slug)).toEqual(["jre"]);
    expect((await searchSpeakers(es, "carmack")).speakers.map((s) => s.id)).toEqual(["s1"]);
    await expect(indexSpeaker(es, { id: "s1" } as never)).resolves.toEqual({ success: true });
  });
});
