import {
  BULK_INSERT_THRESHOLD,
  REALTIME_WINDOW_MS,
  freshEpisodeIds,
  isSyncStale,
  planFeedWrite,
  type FeedPlan,
  type StoredEpisode,
} from "@/services/episodes/catalog";
import type { ParsedEpisode } from "@/services/episodes/rssParser";

const HOUR_MS = 3600_000;
const fresh = new Date(Date.now() - 1 * HOUR_MS).toISOString();
const stale = new Date(Date.now() - 7 * HOUR_MS).toISOString();

describe("isSyncStale", () => {
  test("null (never synced) is stale", () => {
    expect(isSyncStale(null)).toBe(true);
  });
  test("a sync within 6h is fresh", () => {
    expect(isSyncStale(fresh)).toBe(false);
  });
  test("a sync older than 6h is stale", () => {
    expect(isSyncStale(stale)).toBe(true);
  });
});

// The catalog write's plan (ported from ops-runner's podcastIndexIngest.test.ts, whose ingest the
// one write replaced). The database half is in services/__tests__/pglite/podcastIndexDetection.pglite.ts.
describe("planFeedWrite", () => {
  const now = "2026-10-12T00:00:00.000Z";
  const parsed = (guid: string, extra: Partial<ParsedEpisode> = {}): ParsedEpisode => ({ guid, rawGuid: guid, title: `Ep ${guid}`, persons: [], ...extra });
  const stored = (guid: string, extra: Partial<StoredEpisode> = {}): StoredEpisode => ({
    id: `id-${guid}`,
    guid,
    slug: `ep-${guid}`,
    title: `Ep ${guid}`,
    description: null,
    date_published: null,
    duration_seconds: null,
    audio_url: null,
    episode_url: null,
    image_url: null,
    transcript_url: null,
    transcript_mime: null,
    ...extra,
  });

  it("inserts new guids with a unique slug, stamped with the detection time", () => {
    const plan = planFeedWrite([stored("a", { slug: "same-title" })], [parsed("a"), parsed("b", { title: "Same Title" })], now);
    expect(plan.inserts).toHaveLength(1);
    expect(plan.inserts[0]).toMatchObject({ guid: "b", slug: "same-title-2", first_seen_at: now });
  });

  it("a catalog sync stamps nothing", () => {
    expect(planFeedWrite([stored("a")], [parsed("b")], null).inserts[0].first_seen_at).toBeNull();
  });

  it("patches only fields that changed, and never nulls a field the feed omits", () => {
    const plan = planFeedWrite([stored("a", { title: "Old", description: "kept", image_url: "https://img/a" })], [parsed("a", { title: "New", episodeUrl: "https://ep/a" })], now);
    expect(plan.updates).toEqual([{ id: "id-a", patch: { title: "New", episode_url: "https://ep/a" } }]);
  });

  it("does nothing for an unchanged episode", () => {
    const plan = planFeedWrite([stored("a")], [parsed("a")], now);
    expect(plan.inserts).toEqual([]);
    expect(plan.updates).toEqual([]);
  });

  it("heals a CDATA-wrapped stored guid instead of inserting a duplicate, unless its bare twin is stored", () => {
    const plan = planFeedWrite([stored("<![CDATA[x1]]>")], [parsed("x1")], now);
    expect(plan.heals).toEqual([{ id: "id-<![CDATA[x1]]>", to: "x1" }]);
    expect(plan.inserts).toEqual([]);
    expect(planFeedWrite([stored("<![CDATA[x1]]>"), stored("x1")], [parsed("x1")], now).heals).toEqual([]);
  });

  it("treats the same instant in Postgres's timestamp format as unchanged", () => {
    const plan = planFeedWrite([stored("a", { date_published: "2026-10-01T00:00:00+00:00" })], [parsed("a", { datePublished: "2026-10-01T00:00:00.000Z" })], now);
    expect(plan.updates).toEqual([]);
  });

  it("leaves first_seen_at null for catalog inserts: a first sync and a bulk insert", () => {
    expect(planFeedWrite([], [parsed("a")], now).inserts[0].first_seen_at).toBeNull();
    const many = Array.from({ length: BULK_INSERT_THRESHOLD + 1 }, (_, i) => parsed(`n${i}`));
    expect(planFeedWrite([stored("old")], many, now).inserts.every((i) => i.first_seen_at === null)).toBe(true);
  });

  it("heals a changed guid by title and publish date instead of inserting a duplicate", () => {
    const plan = planFeedWrite(
      [stored("old-guid", { title: "Ep 7: Hello", date_published: "2026-10-01T10:00:00+00:00" })],
      [parsed("new-guid", { title: "Ep 7: Hello", datePublished: "2026-10-01T10:30:00.000Z" })],
      now,
    );
    expect(plan.inserts).toEqual([]);
    expect(plan.heals).toEqual([{ id: "id-old-guid", to: "new-guid" }]);
  });

  it("never heals onto a row whose own guid is still in the feed", () => {
    const plan = planFeedWrite(
      [stored("a", { title: "Same", date_published: "2026-10-01T10:00:00+00:00" })],
      [parsed("a", { title: "Same", datePublished: "2026-10-01T10:00:00.000Z" }), parsed("b", { title: "Same", datePublished: "2026-10-01T10:00:00.000Z" })],
      now,
    );
    expect(plan.inserts.map((i) => i.guid)).toEqual(["b"]);
    expect(plan.heals).toEqual([]);
  });

  it("keeps the first of two items sharing a guid", () => {
    const plan = planFeedWrite([], [parsed("a", { title: "First" }), parsed("a", { title: "Second" })], now);
    expect(plan.inserts.map((i) => i.title)).toEqual(["First"]);
  });

  it("flags a first sync and a bulk insert on a known show", () => {
    expect(planFeedWrite([], [parsed("a")], now).firstSync).toBe(true);
    const many = Array.from({ length: BULK_INSERT_THRESHOLD + 1 }, (_, i) => parsed(`n${i}`));
    const plan = planFeedWrite([stored("old")], many, now);
    expect(plan.firstSync).toBe(false);
    expect(plan.bulk).toBe(true);
  });
});

describe("freshEpisodeIds", () => {
  const now = new Date("2026-10-13T10:00:00Z");
  const insert = (guid: string, date: string | null, firstSeen: string | null) => ({
    guid, slug: guid, title: guid, description: null, date_published: date, duration_seconds: null,
    audio_url: null, episode_url: null, image_url: null, transcript_url: null, transcript_mime: null, first_seen_at: firstSeen,
  });
  const plan = (inserts: ReturnType<typeof insert>[]): FeedPlan => ({ heals: [], updates: [], inserts, firstSync: false, bulk: false });

  it("keeps detected inserts published within the window; drops catalog and old rows", () => {
    const p = plan([
      insert("new", "2026-10-13T09:00:00Z", now.toISOString()),
      insert("undated", null, now.toISOString()),
      insert("old", new Date(now.getTime() - REALTIME_WINDOW_MS - 1).toISOString(), now.toISOString()),
      insert("catalog", "2026-10-13T09:00:00Z", null),
    ]);
    const inserted = ["new", "undated", "old", "catalog"].map((g) => ({ id: `id-${g}`, guid: g }));
    expect(freshEpisodeIds(p, inserted, now)).toEqual(["id-new", "id-undated"]);
  });

  it("only what was really inserted: a row a concurrent sync took is not ours", () => {
    const p = plan([insert("new", "2026-10-13T09:00:00Z", now.toISOString())]);
    expect(freshEpisodeIds(p, [], now)).toEqual([]);
  });
});
