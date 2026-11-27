import { cleanStartName, firstNameOf, startGreeting } from "../start";

describe("/start's ?name=", () => {
  it("greets by name, or with the default", () => {
    expect(startGreeting(cleanStartName("Brian"))).toBe("Welcome, Brian!");
    expect(startGreeting(cleanStartName(null))).toBe("Welcome to dLogos!");
    expect(startGreeting(cleanStartName("   "))).toBe("Welcome to dLogos!");
  });

  it("keeps names in any script, with hyphens and apostrophes", () => {
    expect(cleanStartName("Zoë O'Neil-Ávila")).toBe("Zoë O'Neil-Ávila");
    expect(cleanStartName("李明")).toBe("李明");
  });

  it("drops markup, digits and symbols, collapses spaces, and caps the length", () => {
    expect(cleanStartName("<script>alert(1)</script>")).toBe("scriptalertscript");
    expect(cleanStartName("  Ada   Lovelace 123 ")).toBe("Ada Lovelace");
    expect(cleanStartName("x".repeat(80))).toHaveLength(40);
    expect(cleanStartName("!!!")).toBeNull();
  });

  it("fills the first-name field with the first word", () => {
    expect(firstNameOf("Ada Lovelace")).toBe("Ada");
    expect(firstNameOf(null)).toBe("");
  });
});
