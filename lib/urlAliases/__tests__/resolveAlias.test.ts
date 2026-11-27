jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: jest.fn() }));

import { aliasDestination, resolveAlias, type AliasLookup } from "../resolveAlias";
import type { AliasRow } from "@/lib/urlAliases/destination";

/**
 * The same rules `__tests__/pages/d/alias.test.ts` pinned for the Pages route, on
 * the App Router's pure half: every failure is a 404 (`null`), never a redirect
 * to a malformed path.
 */
const ROW: AliasRow = {
  entity_type: "nomination",
  disabled: false,
  podcast: { slug: "the-joe-rogan-experience" },
  profile: { slug: "michael-saylor-b4c167" },
};

const returning = (row: AliasRow | null) => jest.fn<ReturnType<AliasLookup>, Parameters<AliasLookup>>(async () => row);

describe("resolveAlias", () => {
  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it("derives the destination and carries the visitor's query through, minus alias", async () => {
    const lookup = returning(ROW);
    await expect(resolveAlias("JRE-Saylor", { ref: "abc", alias: "x", t: ["1", "2"] }, lookup)).resolves.toBe(
      "/podcasts/the-joe-rogan-experience/guests/michael-saylor-b4c167?ref=abc&t=1&t=2",
    );
    expect(lookup).toHaveBeenCalledWith("jre-saylor");
  });

  it("has no query string when the visitor sent none", async () => {
    await expect(resolveAlias("jre", {}, returning(ROW))).resolves.toBe(
      "/podcasts/the-joe-rogan-experience/guests/michael-saylor-b4c167",
    );
  });

  it("decodes, trims and lowercases the segment (App Router params arrive encoded)", async () => {
    const lookup = returning(ROW);
    await resolveAlias("%20JRE%20", {}, lookup);
    expect(lookup).toHaveBeenCalledWith("jre");
  });

  it("keeps a malformed escape as-is instead of throwing", async () => {
    const lookup = returning(null);
    await expect(resolveAlias("bad%E0", {}, lookup)).resolves.toBeNull();
    expect(lookup).toHaveBeenCalledWith("bad%e0");
  });

  it.each([
    ["an unknown alias", returning(null)],
    ["a disabled alias", returning({ ...ROW, disabled: true })],
    ["a dangling ref", returning({ ...ROW, podcast: null })],
  ])("misses on %s", async (_label, lookup) => {
    await expect(resolveAlias("jre", {}, lookup)).resolves.toBeNull();
  });

  it("misses (and logs) when the read fails", async () => {
    const lookup = jest.fn<ReturnType<AliasLookup>, Parameters<AliasLookup>>(async () => {
      throw new Error("boom");
    });
    await expect(resolveAlias("jre", {}, lookup)).resolves.toBeNull();
    expect(console.error).toHaveBeenCalled();
  });

  it("misses on a blank alias without touching the database", async () => {
    const lookup = returning(ROW);
    await expect(resolveAlias("   ", {}, lookup)).resolves.toBeNull();
    await expect(resolveAlias(undefined, {}, lookup)).resolves.toBeNull();
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe("aliasDestination (the proxy's check)", () => {
  it("answers the destination without the query, null on a miss", async () => {
    await expect(aliasDestination("JRE", returning(ROW))).resolves.toBe(
      "/podcasts/the-joe-rogan-experience/guests/michael-saylor-b4c167",
    );
    await expect(aliasDestination("jre", returning(null))).resolves.toBeNull();
  });

  it("throws when the read fails, so a failed read is never taken for a miss", async () => {
    const lookup = jest.fn<ReturnType<AliasLookup>, Parameters<AliasLookup>>(async () => {
      throw new Error("boom");
    });
    await expect(aliasDestination("jre", lookup)).rejects.toThrow("boom");
  });
});
