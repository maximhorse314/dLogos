import { bareHandle, isStaffEmail, matchName, personName, toHandle } from "@/services/profiles/identity";

describe("profiles/identity", () => {
  it("toHandle gives the canonical @lowercase handle, or null", () => {
    expect(toHandle("Foo")).toBe("@foo");
    expect(toHandle(" @@Foo_Bar ")).toBe("@foo_bar");
    expect(toHandle("@")).toBeNull();
    expect(toHandle("  ")).toBeNull();
    expect(toHandle(null)).toBeNull();
    expect(toHandle(undefined)).toBeNull();
  });

  it("bareHandle drops the @ and lowercases, empty when missing", () => {
    expect(bareHandle("@Foo")).toBe("foo");
    expect(bareHandle(" foo ")).toBe("foo");
    expect(bareHandle(null)).toBe("");
  });

  it("personName joins the name parts, else the bare handle, else empty", () => {
    expect(personName(" Ada ", "Lovelace", "@ada")).toBe("Ada Lovelace");
    expect(personName("Ada", null, "@ada")).toBe("Ada");
    expect(personName(null, "", "@Ada")).toBe("ada");
    expect(personName(null, null, null)).toBe("");
    expect(personName(null, null) || "Speaker").toBe("Speaker");
  });

  it("matchName ignores accents, case, punctuation and spacing", () => {
    expect(matchName("Brené  Brown")).toBe("brene brown");
    expect(matchName("Beyoncé Knowles-Carter")).toBe("beyonce knowles carter");
    expect(matchName("O’Brien")).toBe(matchName("O'Brien"));
    expect(matchName("  李 小龙 ")).toBe("李 小龙");
    expect(matchName(null)).toBe("");
  });

  it("isStaffEmail: any @dlogos.xyz address or the allow-list, case-insensitive", () => {
    expect(isStaffEmail("Ops@DLogos.xyz")).toBe(true);
    expect(isStaffEmail("daginaruto@gmail.com")).toBe(true);
    expect(isStaffEmail("fan@gmail.com")).toBe(false);
    expect(isStaffEmail("ops@dlogos.xyz.evil.com")).toBe(false);
    expect(isStaffEmail(null)).toBe(false);
  });
});
