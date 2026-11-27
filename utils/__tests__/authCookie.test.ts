import "@testing-library/jest-dom";
import { clearSignedInCookie, readSignedInFromCookieHeader } from "@/utils/authCookie";
import * as authCookie from "@/utils/authCookie";

describe("authCookie", () => {
  beforeEach(() => {
    // Clear all cookies between tests
    document.cookie.split(";").forEach((c) => {
      const eq = c.indexOf("=");
      const name = (eq > -1 ? c.substring(0, eq) : c).trim();
      document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
    });
  });

  it("never writes a signed-in hint from the browser (the server does, with the identity's lifetime)", () => {
    expect(Object.keys(authCookie)).not.toContain("setSignedInCookie");
  });

  it("clearSignedInCookie removes the hint", () => {
    document.cookie = "dlogos_signed_in=1; path=/";
    clearSignedInCookie();
    expect(document.cookie).not.toMatch(/(?:^|;\s*)dlogos_signed_in=1(?:;|$)/);
  });

  it("readSignedInFromCookieHeader parses raw header strings", () => {
    expect(readSignedInFromCookieHeader("")).toBe(false);
    expect(readSignedInFromCookieHeader("foo=bar")).toBe(false);
    expect(readSignedInFromCookieHeader("dlogos_signed_in=1")).toBe(true);
    expect(readSignedInFromCookieHeader("foo=bar; dlogos_signed_in=1; baz=qux")).toBe(true);
    expect(readSignedInFromCookieHeader("dlogos_signed_in=0")).toBe(false);
    expect(readSignedInFromCookieHeader(undefined)).toBe(false);
  });
});
