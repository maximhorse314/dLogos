const cacheLife = jest.fn();
const getProfileGate = jest.fn();
/** The entity statement, as the gate's runner answers its `gate` part. */
const getProfilePageEntity = async (db: unknown, input: { slug: string }) => ({ gate: await getProfileGate(db, input), hosted: [], og: null, nominated: false });
const findLegacyProfileSlug = jest.fn();

jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
jest.mock("next/navigation", () => ({ unstable_rethrow: jest.fn() }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/profiles", () => ({
  findLegacyProfileSlug: (...args: unknown[]) => findLegacyProfileSlug(...args),
}));
jest.mock("@/services/profiles/page", () => ({
  getProfilePageEntity: (db: unknown, input: { slug: string }) => getProfilePageEntity(db, input),
}));

import { loadLegacyProfileSlug, loadProfile, loadProfileGate } from "../loaders";

const GATE = {
  id: "prof-1",
  username: "ada",
  slug: "ada-lovelace-abc123",
  first_name: "Ada",
  last_name: "Lovelace",
  custom_title: null,
  x_handle: "@ada",
  bio: "Mathematician",
  image_url: null,
  website: null,
  node_type: "kol",
  page_config: null,
  social_links: [],
  categories: ["Science"],
  tags: ["math"],
  isRegistered: false,
};

const ok = (data: unknown) => data;

let n = 0;
const slug = () => `slug-${++n}`;

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});

describe("loadProfileGate through the entity statement", () => {
  it("returns the service's profile and caches it in the entity tier", async () => {
    getProfileGate.mockResolvedValueOnce(ok(GATE));
    const s = slug();
    await expect(loadProfileGate(s)).resolves.toEqual({ kind: "ok", profile: GATE });
    expect(getProfileGate).toHaveBeenCalledWith(expect.anything(), { slug: s });
    expect(cacheLife).toHaveBeenCalledWith("entity");
  });

  it("looks the segment up decoded, trimmed and lowercased", async () => {
    getProfileGate.mockResolvedValueOnce(ok(GATE));
    await loadProfileGate("%20Ada-Lovelace-ABC123 ");
    expect(getProfileGate).toHaveBeenCalledWith(expect.anything(), { slug: "ada-lovelace-abc123" });
  });

  it("holds a miss briefly (MISS_LIFE) and reports it missing", async () => {
    getProfileGate.mockResolvedValue(ok(null));
    const s = slug();
    await expect(loadProfileGate(s)).resolves.toEqual({ kind: "missing" });
    expect(cacheLife).toHaveBeenCalledWith({ stale: 30, revalidate: 30, expire: 300 });
    await expect(loadProfile(s)).resolves.toBeNull();
  });

  it("treats a failed read as unavailable, never a 404, and loadProfile throws", async () => {
    getProfileGate.mockRejectedValue(new Error("connection reset"));
    const s = slug();
    await expect(loadProfileGate(s)).resolves.toEqual({ kind: "unavailable" });
    await expect(loadProfile(s)).rejects.toThrow("profile_lookup_unavailable");
    // Held seconds inside the cache (a per-request hole at build), never the entity tier.
    expect(cacheLife).toHaveBeenCalledWith("seconds");
    expect(cacheLife).not.toHaveBeenCalledWith("entity");
  });
});

describe("loadLegacyProfileSlug", () => {
  it("asks the service with the normalized segment; a failed read is no redirect", async () => {
    findLegacyProfileSlug.mockResolvedValueOnce("ada-lovelace-abc123");
    await expect(loadLegacyProfileSlug("Ada")).resolves.toBe("ada-lovelace-abc123");
    expect(findLegacyProfileSlug).toHaveBeenCalledWith(expect.anything(), { segment: "ada" });

    jest.spyOn(console, "error").mockImplementation(() => {});
    findLegacyProfileSlug.mockRejectedValueOnce(new Error("down"));
    await expect(loadLegacyProfileSlug("@grace")).resolves.toBeNull();
  });
});
