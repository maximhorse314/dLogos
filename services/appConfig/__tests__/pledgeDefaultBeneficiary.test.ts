import { PLEDGE_DEFAULT_ORGANIZATION_KEY, resolvePledgeDefaultOrganizationId } from "@/services/appConfig/pledgeDefaultBeneficiary";

// The pure resolver; the read (getPledgeDefaultOrganizationId) is tested on real rows in
// services/__tests__/pglite/pledgeConfig.pglite.ts.

const ID = "00000000-0000-4000-8000-0000000000c1";

function rows(value: unknown) {
  return [{ key: PLEDGE_DEFAULT_ORGANIZATION_KEY, value }];
}

/**
 * FAIL-SAFE IN ONE DIRECTION ONLY: null. Null is exactly the behaviour that shipped
 * before this tier existed — the resolver refuses the pledge. So a database anomaly
 * can narrow the chain back to what it was, and can never invent a recipient.
 */
describe("resolvePledgeDefaultOrganizationId", () => {
  it("returns the configured uuid", () => {
    expect(resolvePledgeDefaultOrganizationId(rows(ID))).toBe(ID);
  });

  it("tolerates surrounding whitespace, because an id is an id", () => {
    expect(resolvePledgeDefaultOrganizationId(rows(` ${ID}\n`))).toBe(ID);
  });

  it.each([
    ["an empty string (the cleared state)", ""],
    ["whitespace only", "   "],
    ["a slug rather than an id", "center-for-humane-technology"],
    ["an EIN", "823492182"],
    ["a truncated uuid", ID.slice(0, 20)],
    ["a number", 12345],
    ["a boolean", true],
    ["null", null],
    ["an object", { id: ID }],
  ])("treats %s as no default", (_label, value) => {
    expect(resolvePledgeDefaultOrganizationId(rows(value))).toBeNull();
  });

  it("treats an absent row, an empty list and a non-array as no default", () => {
    expect(resolvePledgeDefaultOrganizationId([{ key: "environment", value: "testnet" }])).toBeNull();
    expect(resolvePledgeDefaultOrganizationId([])).toBeNull();
    expect(resolvePledgeDefaultOrganizationId(null)).toBeNull();
    expect(resolvePledgeDefaultOrganizationId(undefined)).toBeNull();
  });

  it("survives a malformed row without throwing", () => {
    expect(
      resolvePledgeDefaultOrganizationId([
        null as never,
        { key: 7 as never, value: ID },
        { key: PLEDGE_DEFAULT_ORGANIZATION_KEY, value: ID },
      ])
    ).toBe(ID);
  });
});
