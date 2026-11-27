/** @jest-environment node */
let requestHeaders = new Headers();
const set = jest.fn();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders, cookies: async () => ({ set }) }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));

import { verifySitePassword } from "../actions";
import { SITE_PASSWORD } from "@/lib/auth/sitePassword";

let ipSeq = 0;
beforeEach(() => {
  set.mockClear();
  requestHeaders = new Headers({ "x-forwarded-for": `30.0.0.${++ipSeq}` });
});

describe("verifySitePassword", () => {
  it("sets the site-access cookie for the right password", async () => {
    expect(await verifySitePassword(SITE_PASSWORD)).toEqual({ success: true, data: null, message: "Password verified! Redirecting...", error: null });
    expect(set).toHaveBeenCalledWith("site-access", "granted", expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }));
  });

  it("refuses a wrong password with a message and sets nothing", async () => {
    expect(await verifySitePassword("nope")).toEqual({ success: false, data: null, message: "Invalid password", error: "invalid_password" });
    expect(set).not.toHaveBeenCalled();
  });

  it("refuses a value that is not a password", async () => {
    expect(await verifySitePassword({ password: SITE_PASSWORD })).toMatchObject({ success: false, message: "Invalid password", error: "invalid_input" });
    expect(set).not.toHaveBeenCalled();
  });

  it("is rate limited (10 a minute per IP)", async () => {
    for (let i = 0; i < 10; i++) await verifySitePassword("nope");
    expect(await verifySitePassword(SITE_PASSWORD)).toMatchObject({ success: false, error: "rate_limited" });
    expect(set).not.toHaveBeenCalled();
  });
});
