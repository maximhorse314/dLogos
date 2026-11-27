import { callerHash, isAppOrigin } from "@/services/webPeopleSearch/log";

// The call ledger's writes and counts are pinned on PGlite (services/__tests__/pglite/webPeopleSearch.pglite.ts).

describe("callerHash", () => {
  it("buckets a caller without storing the IP, and is stable", () => {
    const a = callerHash("203.0.113.7");
    expect(a).not.toBeNull();
    expect(a).not.toContain("203.0.113.7");
    expect(callerHash("203.0.113.7")).toBe(a);
    expect(callerHash("203.0.113.8")).not.toBe(a);
  });

  // x-forwarded-for is a list; only the client entry identifies the caller.
  it("reads the client entry of an x-forwarded-for chain", () => {
    expect(callerHash("203.0.113.7, 70.41.3.18, 150.172.238.178")).toBe(callerHash("203.0.113.7"));
  });

  // An unknown caller must NOT collapse into one shared bucket - everyone
  // behind it would burn each other's allowance.
  it("returns null for an unknown caller", () => {
    expect(callerHash("unknown")).toBeNull();
    expect(callerHash(undefined)).toBeNull();
    expect(callerHash("")).toBeNull();
  });
});

describe("isAppOrigin", () => {
  // A real browser cannot lie about these, which is what makes them usable.
  it("treats a same-origin browser request as the app", () => {
    expect(isAppOrigin({ "sec-fetch-site": "same-origin", host: "dlogos.xyz" })).toBe(true);
    expect(isAppOrigin({ origin: "https://dlogos.xyz", host: "dlogos.xyz" })).toBe(true);
    expect(isAppOrigin({ referer: "https://dlogos.xyz/explore", host: "dlogos.xyz" })).toBe(true);
  });

  // Compared against the request's own Host, so previews/testnet/localhost all
  // work with no allowlist to maintain.
  it("works for any deployment host without an allowlist", () => {
    expect(isAppOrigin({ origin: "http://localhost:3000", host: "localhost:3000" })).toBe(true);
    expect(isAppOrigin({ origin: "https://testnet.dlogos.xyz", host: "testnet.dlogos.xyz" })).toBe(true);
  });

  // The default must be the SMALL tier: an unattributed caller is external.
  it("treats a header-less or cross-origin caller as external", () => {
    expect(isAppOrigin({ host: "dlogos.xyz" })).toBe(false);
    expect(isAppOrigin({ origin: "https://evil.example", host: "dlogos.xyz" })).toBe(false);
    expect(isAppOrigin({ origin: "not-a-url", host: "dlogos.xyz" })).toBe(false);
    expect(isAppOrigin({})).toBe(false);
  });
});
