const resolvePerson = jest.fn();
const cacheLife = jest.fn();

jest.mock("next/cache", () => ({ cacheLife: (profile: unknown) => cacheLife(profile) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/profiles", () => ({ resolvePerson: (...a: unknown[]) => resolvePerson(...a) }));

import { MISS_LIFE } from "@/app/_shared/lib/nullOnFailure";
import { resolveNomineeSlug } from "../loaders";

beforeEach(() => jest.clearAllMocks());

describe("resolveNomineeSlug", () => {
  // A handle lookup logs its `[nomination:q]` timing line on purpose (app/_shared/lib/timing.ts).
  let logSpy: jest.SpyInstance;
  beforeEach(() => {
    logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => logSpy.mockRestore());

  it("returns a hyphenated segment as the slug with no query", async () => {
    await expect(resolveNomineeSlug("lex", "sam-altman-d3a002")).resolves.toBe("sam-altman-d3a002");
    expect(resolvePerson).not.toHaveBeenCalled();
  });

  it("resolves a legacy handle URL to the person's slug (profiles.resolvePerson), cached for the entity tier", async () => {
    resolvePerson.mockResolvedValueOnce({ id: "p1", slug: "sam-altman-d3a002" });
    await expect(resolveNomineeSlug("lex", "SamA")).resolves.toBe("sam-altman-d3a002");
    expect(resolvePerson).toHaveBeenCalledWith("db", "@sama");
    expect(cacheLife).toHaveBeenCalledWith("entity");
    expect(logSpy).toHaveBeenCalledWith("[nomination:q]", expect.stringContaining("\"label\":\"handle\""));
  });

  it("returns null for an unknown handle (the caller 404s), held for MISS_LIFE", async () => {
    resolvePerson.mockResolvedValueOnce(null);
    await expect(resolveNomineeSlug("lex", "nobodyhere")).resolves.toBeNull();
    expect(cacheLife).toHaveBeenCalledWith(MISS_LIFE);
  });

  it("throws on a failed read rather than claiming a 404", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    resolvePerson.mockRejectedValueOnce(new Error("boom"));
    await expect(resolveNomineeSlug("lex", "sama")).rejects.toThrow("handle lookup failed");
    expect(cacheLife).toHaveBeenCalledWith("seconds");
    errorSpy.mockRestore();
  });
});
