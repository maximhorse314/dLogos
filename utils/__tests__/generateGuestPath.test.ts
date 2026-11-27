import { generateGuestPath } from "../utils";

describe("generateGuestPath", () => {
  it("prefers the profile slug", () => {
    expect(generateGuestPath("lex", { slug: "ada-a1b2c3", x_handle: "@ada" }))
      .toBe("/podcasts/lex/guests/ada-a1b2c3");
  });
  it("works for X-less guests", () => {
    expect(generateGuestPath("lex", { slug: "ada-a1b2c3", x_handle: null }))
      .toBe("/podcasts/lex/guests/ada-a1b2c3");
  });
  it("falls back to the bare handle", () => {
    expect(generateGuestPath("lex", { slug: null, x_handle: "@ada" }))
      .toBe("/podcasts/lex/guests/ada");
  });
  it("returns null when no identifier exists", () => {
    expect(generateGuestPath("lex", { slug: null, x_handle: null })).toBeNull();
  });
});
