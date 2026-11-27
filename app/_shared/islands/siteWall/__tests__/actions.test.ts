/** @jest-environment node */
// The wall's question: the flag (cached, `services/appConfig`) and the `site-access` cookie.
let jar = new Map<string, string>();
const getPasswordProtection = jest.fn();
jest.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "40.0.0.1" }),
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
}));
jest.mock("next/cache", () => ({ cacheLife: () => undefined }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/appConfig", () => ({ getPasswordProtection: (...args: unknown[]) => getPasswordProtection(...args) }));

import { siteWallAction } from "../actions";

beforeEach(() => {
  jar = new Map();
  getPasswordProtection.mockReset();
});

describe("siteWallAction", () => {
  it("needs the password when the flag is on and the cookie is not granted", async () => {
    getPasswordProtection.mockResolvedValue(true);
    expect(await siteWallAction()).toBe(true);
    expect(getPasswordProtection).toHaveBeenCalledWith("db", { envFallback: false });
  });

  it("lets a granted visitor in without reading the flag", async () => {
    jar.set("site-access", "granted");
    expect(await siteWallAction()).toBe(false);
    expect(getPasswordProtection).not.toHaveBeenCalled();
  });

  it("needs nothing when the flag is off", async () => {
    getPasswordProtection.mockResolvedValue(false);
    expect(await siteWallAction()).toBe(false);
  });

  it("falls back to the env (off unless FORCE_PASSWORD_PROTECTION) when the flag cannot be read", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    getPasswordProtection.mockRejectedValue(new Error("down"));
    expect(await siteWallAction()).toBe(false);
    jest.restoreAllMocks();
  });
});
