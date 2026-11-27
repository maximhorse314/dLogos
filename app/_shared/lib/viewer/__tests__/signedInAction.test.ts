/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders, cookies: async () => ({ toString: (): string => "" }) }));
let identity: { profile_id: string; email: string } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => identity, identitySecondsLeft: () => (identity ? 3600 : 0) }));
const getDb = jest.fn();
jest.mock("@/db/client", () => ({ getDb: () => getDb() }));

import { loadSignedInAction } from "../actions";

let ipSeq = 0;
beforeEach(() => {
  identity = null;
  getDb.mockReset();
  requestHeaders = new Headers({ "x-forwarded-for": `60.0.0.${++ipSeq}` });
});

describe("loadSignedInAction", () => {
  it("answers the seconds the identity has left (0: no viewer), with no database read", async () => {
    expect(await loadSignedInAction()).toBe(0);
    identity = { profile_id: "p-1", email: "fan@example.com" };
    expect(await loadSignedInAction()).toBe(3600);
    expect(getDb).not.toHaveBeenCalled();
  });

  it("is refused over its limit (120 a minute), which rejects instead of answering signed out", async () => {
    for (let i = 0; i < 120; i++) await loadSignedInAction();
    await expect(loadSignedInAction()).rejects.toMatchObject({ code: "rate_limited" });
  });
});
