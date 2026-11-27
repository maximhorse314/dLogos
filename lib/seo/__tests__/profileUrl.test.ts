import { profileUrl, profileUrlAbsolute } from "../profileUrl";

jest.mock("@/lib/seo", () => ({ SITE_URL: "https://dlogos.xyz" }));

describe("profileUrl", () => {
  it("strips leading @ and lowercases", () => {
    expect(profileUrl("@SAMA")).toBe("/profiles/sama");
    expect(profileUrl("Sama")).toBe("/profiles/sama");
  });

  it("URL-encodes uncommon characters", () => {
    expect(profileUrl("user.name")).toBe("/profiles/user.name");
    expect(profileUrl("name with space")).toBe("/profiles/name%20with%20space");
  });

  it("returns the bare /profiles list for falsy input (used as fallback)", () => {
    expect(profileUrl(null)).toBe("/profiles");
    expect(profileUrl(undefined)).toBe("/profiles");
    expect(profileUrl("")).toBe("/profiles");
  });
});

describe("profileUrlAbsolute", () => {
  it("prefixes with the site URL", () => {
    expect(profileUrlAbsolute("sama")).toBe("https://dlogos.xyz/profiles/sama");
  });
});
