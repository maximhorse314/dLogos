import {
  PLEDGE_BENEFICIARY_FREEZE_OVERRIDE_KEY,
  resolveBeneficiaryFreezeOverride,
} from "@/constants/appConfigGuardrails";

/**
 * The whole point of this suite is the MATRIX: only one cell of it may bypass D9's
 * beneficiary freeze, and every other cell -- including every way the read can go
 * wrong -- has to resolve to "frozen". A bug here is not a broken feature, it is an
 * admin re-pointing the charity a backer directed their money to.
 *
 * The SQL function `pledge_beneficiary_freeze_override_active()` is the counterpart of
 * this resolver and must agree with it cell for cell; the pgTAP suite
 * (supabase/tests/database/pledging/nomination_beneficiaries.test.sql) asserts the same
 * matrix against the trigger. The read (getBeneficiaryFreezeOverride, incl. its fail-safe on a
 * throwing database) is tested on real rows in services/__tests__/pglite/pledgeConfig.pglite.ts.
 */
const OVERRIDE = PLEDGE_BENEFICIARY_FREEZE_OVERRIDE_KEY;

const rows = (environment: string | null, override: string | null) => [
  ...(environment === null ? [] : [{ key: "environment", value: environment }]),
  ...(override === null ? [] : [{ key: OVERRIDE, value: override }]),
];

describe("resolveBeneficiaryFreezeOverride", () => {
  it("bypasses the freeze ONLY on a non-production environment with the override set to true", () => {
    expect(resolveBeneficiaryFreezeOverride(rows("testnet", "true"))).toBe(true);
    expect(resolveBeneficiaryFreezeOverride(rows("development", "true"))).toBe(true);
  });

  it("never bypasses the freeze in production, whatever the override says", () => {
    expect(resolveBeneficiaryFreezeOverride(rows("production", "true"))).toBe(false);
    expect(resolveBeneficiaryFreezeOverride(rows("production", "false"))).toBe(false);
    expect(resolveBeneficiaryFreezeOverride(rows("production", null))).toBe(false);
  });

  it("treats a MISSING environment row as production", () => {
    // A database that has not said what it is does not get to be treated as a toy.
    expect(resolveBeneficiaryFreezeOverride(rows(null, "true"))).toBe(false);
  });

  it("keeps the freeze when the override row is missing or is not exactly true", () => {
    expect(resolveBeneficiaryFreezeOverride(rows("testnet", null))).toBe(false);
    expect(resolveBeneficiaryFreezeOverride(rows("testnet", "false"))).toBe(false);
    // Exact, like the pledge kill-switches: a value the toggle did not write is a value
    // nobody chose, and guessing at intent here is guessing about a consent record.
    expect(resolveBeneficiaryFreezeOverride(rows("testnet", "TRUE"))).toBe(false);
    expect(resolveBeneficiaryFreezeOverride(rows("testnet", " true "))).toBe(false);
    expect(resolveBeneficiaryFreezeOverride(rows("testnet", "1"))).toBe(false);
  });

  it("keeps the freeze for a non-string value or a non-array read", () => {
    expect(
      resolveBeneficiaryFreezeOverride([
        { key: "environment", value: { env: "testnet" } },
        { key: OVERRIDE, value: true },
      ])
    ).toBe(false);
    expect(resolveBeneficiaryFreezeOverride(null)).toBe(false);
    expect(resolveBeneficiaryFreezeOverride(undefined)).toBe(false);
  });
});
