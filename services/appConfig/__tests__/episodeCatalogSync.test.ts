import type { Db } from "@/db/client";
import { EPISODE_CATALOG_SYNC_MODE_KEY, getEpisodeCatalogSyncMode, parseEpisodeCatalogSyncMode } from "../episodeCatalogSync";

/** A db whose `select().from().where()` resolves to `rows`, or throws. */
const dbReturning = (rows: Array<{ key: string; value: string }>) =>
  ({ select: () => ({ from: () => ({ where: async () => rows }) }) }) as unknown as Db;
const brokenDb = { select() { throw new Error("db down"); } } as unknown as Db;

describe("parseEpisodeCatalogSyncMode", () => {
  it("is on for 'on' and for a missing row", () => {
    expect(parseEpisodeCatalogSyncMode("on")).toBe("on");
    expect(parseEpisodeCatalogSyncMode(" ON ")).toBe("on");
    expect(parseEpisodeCatalogSyncMode(undefined)).toBe("on");
    expect(parseEpisodeCatalogSyncMode(null)).toBe("on");
  });

  it("is off for 'off' and for any other value", () => {
    expect(parseEpisodeCatalogSyncMode("off")).toBe("off");
    expect(parseEpisodeCatalogSyncMode("")).toBe("off");
    expect(parseEpisodeCatalogSyncMode("true")).toBe("off");
    expect(parseEpisodeCatalogSyncMode("incremental")).toBe("off");
  });
});

describe("getEpisodeCatalogSyncMode", () => {
  it("reads the row", async () => {
    expect(await getEpisodeCatalogSyncMode(dbReturning([{ key: EPISODE_CATALOG_SYNC_MODE_KEY, value: "on" }]))).toBe("on");
    expect(await getEpisodeCatalogSyncMode(dbReturning([{ key: EPISODE_CATALOG_SYNC_MODE_KEY, value: "off" }]))).toBe("off");
    expect(await getEpisodeCatalogSyncMode(dbReturning([{ key: EPISODE_CATALOG_SYNC_MODE_KEY, value: "garbage" }]))).toBe("off");
  });

  it("is on when the row is missing", async () => {
    expect(await getEpisodeCatalogSyncMode(dbReturning([]))).toBe("on");
  });

  it("is off when the read throws (fails safe under load)", async () => {
    expect(await getEpisodeCatalogSyncMode(brokenDb)).toBe("off");
  });
});
