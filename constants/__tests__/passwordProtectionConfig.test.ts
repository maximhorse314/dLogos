import { resolvePasswordProtectionEnabled } from "@/constants/passwordProtectionConfig";

describe("resolvePasswordProtectionEnabled", () => {
  it("uses the DB row when present, regardless of env fallback", () => {
    expect(
      resolvePasswordProtectionEnabled([{ key: "password_protection_enabled", value: "true" }], false),
    ).toBe(true);
    expect(
      resolvePasswordProtectionEnabled([{ key: "password_protection_enabled", value: "false" }], true),
    ).toBe(false);
  });

  it("is case-insensitive and trims whitespace", () => {
    expect(
      resolvePasswordProtectionEnabled([{ key: "password_protection_enabled", value: " TRUE " }], false),
    ).toBe(true);
  });

  it("falls back to the env value when no row exists", () => {
    expect(resolvePasswordProtectionEnabled([], true)).toBe(true);
    expect(resolvePasswordProtectionEnabled([], false)).toBe(false);
  });

  it("ignores unrelated app_configs rows", () => {
    expect(
      resolvePasswordProtectionEnabled([{ key: "admin_management_disabled", value: "true" }], false),
    ).toBe(false);
  });
});
