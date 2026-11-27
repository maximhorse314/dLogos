// speakerIdentifier is a pure function, but it's co-located in
// postNominationSignature.ts alongside getFEAccessToken(), which transitively
// instantiates a module-level Supabase client (frontendAuthService) that
// throws in the no-env test environment. Mock that one import so the module
// loads; nothing else in this file needs mocking since we only call the pure
// helper.
jest.mock("@/utils/auth", () => ({
  __esModule: true,
  getFEAccessToken: jest.fn(),
}));

import { speakerIdentifier } from "@/lib/nomination/postNominationSignature";

describe("speakerIdentifier", () => {
  it("prefers the slug when present", () => {
    expect(speakerIdentifier({ slug: "ada-historian-a1b2c3", x_handle: "@adahistorian" })).toBe(
      "ada-historian-a1b2c3",
    );
    expect(speakerIdentifier({ slug: "elon-musk-bd8ff6" })).toBe("elon-musk-bd8ff6");
  });

  it("falls back to the bare, lowercased handle when there's no slug", () => {
    expect(speakerIdentifier({ x_handle: "@ElonMusk" })).toBe("elonmusk");
    expect(speakerIdentifier({ x_handle: "elonmusk" })).toBe("elonmusk");
    expect(speakerIdentifier({ x_handle: "@GHOSTHANDLE" })).toBe("ghosthandle");
  });

  it("returns null when neither slug nor x_handle is present", () => {
    expect(speakerIdentifier({})).toBeNull();
  });

  it("returns null when slug is explicitly null and there's no x_handle", () => {
    expect(speakerIdentifier({ slug: null })).toBeNull();
  });

  it("ignores an empty-string x_handle (falsy) when slug is absent", () => {
    expect(speakerIdentifier({ x_handle: "" })).toBeNull();
  });
});
