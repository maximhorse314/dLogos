import { normalizeManagerEmail, opsStayInPodcast } from "@/services/podcasts";
import type { Db } from "@/db/client";
import type { WriteOp } from "@/services/opsRunner/client";

// The reads and writes run on PGlite: services/__tests__/pglite/podcastManagers.pglite.ts.

const PODCAST = "10000000-0000-4000-8000-000000000001";
const OTHER = "10000000-0000-4000-8000-000000000002";
/** A database that must not be read. */
const noReads = new Proxy({}, { get: () => () => { throw new Error("read"); } }) as unknown as Db;

describe("normalizeManagerEmail", () => {
  it("lowercases and trims an address", () => {
    expect(normalizeManagerEmail("  Host@Show.FM ")).toBe("host@show.fm");
  });
  it("refuses what is not an address", () => {
    expect(normalizeManagerEmail("host")).toBeNull();
    expect(normalizeManagerEmail(undefined)).toBeNull();
    expect(normalizeManagerEmail(42)).toBeNull();
  });
});

describe("opsStayInPodcast without a read", () => {
  it("allows the podcast's own row and inserts stamped with it", async () => {
    const ops: WriteOp[] = [
      { table: "podcasts", action: "update", values: { description: "x" }, match: { id: PODCAST } },
      { table: "podcasts", action: "merge", patch: {}, match: { id: PODCAST } },
      { table: "topics", action: "insert", rows: [{ podcast_id: PODCAST, title: "t" }] },
      { table: "podcast_nomination_metadata", action: "upsert", rows: [{ podcast_id: PODCAST }] },
    ];
    await expect(opsStayInPodcast(noReads, { ops, podcastId: PODCAST })).resolves.toBe(true);
  });

  it("refuses another podcast's row, a profile write, a podcasts insert and an unscoped breakdown row", async () => {
    const refuse = (op: WriteOp) => opsStayInPodcast(noReads, { ops: [op], podcastId: PODCAST });
    await expect(refuse({ table: "podcasts", action: "update", values: {}, match: { id: OTHER } })).resolves.toBe(false);
    await expect(refuse({ table: "profiles", action: "update", values: {}, match: { id: "p1" } })).resolves.toBe(false);
    await expect(refuse({ table: "podcasts", action: "insert", rows: [{ id: PODCAST }] })).resolves.toBe(false);
    await expect(refuse({ table: "topics", action: "insert", rows: [{ podcast_id: OTHER }] })).resolves.toBe(false);
    await expect(refuse({ table: "episode_chapters", action: "delete", match: { id: "c1" } })).resolves.toBe(false);
    await expect(refuse({ table: "episode_chapters", action: "insert", rows: [{ title: "Intro", start_ms: 0 }] })).resolves.toBe(false);
  });
});
