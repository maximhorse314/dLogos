/** @jest-environment node */
// The bell's poll route: its HTTP-only cases (auth, query, a failed read). Its reads run on PGlite
// through the service: services/__tests__/pglite/notifications.pglite.ts.
import { callRoute, closeContractServer, type RouteModule } from "@/__tests__/helpers/apiRoute";

const listInbox = jest.fn();
const resolveFan = jest.fn();
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/notifications", () => ({ listInbox: (...a: unknown[]) => listInbox(...a) }));
jest.mock("@/services/pledges/backer", () => ({ resolvePledgeBacker: (_c: unknown, token: string) => resolveFan(token) }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => ({}) }));

const route = require("@/app/api/v2/notifications/route") as RouteModule;
const TOKEN = "t".repeat(40);

let ip = 0;
async function get(query: string, token?: string) {
  const out = await callRoute(route, {
    method: "GET",
    path: `/api/v2/notifications${query}`,
    headers: { "x-forwarded-for": `10.32.0.${++ip}`, ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  return { status: out.status, body: JSON.parse(out.body) };
}

afterAll(async () => {
  await closeContractServer();
});
beforeEach(() => jest.clearAllMocks());

describe("GET /api/v2/notifications", () => {
  it("answers the fan's first page with the unread count", async () => {
    resolveFan.mockResolvedValueOnce("fan-1");
    listInbox.mockResolvedValueOnce({ notifications: [], unread_count: 3, next_cursor: null });
    expect(await get("?limit=1", TOKEN)).toEqual({ status: 200, body: { success: true, data: { notifications: [], unread_count: 3, next_cursor: null }, error: null } });
    expect(listInbox).toHaveBeenCalledWith({}, { profileId: "fan-1", limit: 1, cursor: null, unreadOnly: false });
  });

  it("answers an empty inbox, never sign_in, without a live Supabase session (a wallet-only fan's bell)", async () => {
    const empty = { status: 200, body: { success: true, data: { notifications: [], unread_count: 0, next_cursor: null }, error: null } };
    expect(await get("?limit=1")).toEqual(empty);
    resolveFan.mockResolvedValueOnce(null);
    expect(await get("?limit=1", TOKEN)).toEqual(empty);
    expect(listInbox).not.toHaveBeenCalled();
  });

  it("answers a failed read with 500 and no internals", async () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => undefined);
    resolveFan.mockResolvedValueOnce("fan-1");
    listInbox.mockRejectedValueOnce(new Error("connection reset"));
    const out = await get("", TOKEN);
    expect(out).toMatchObject({ status: 500, body: { success: false, error: "internal" } });
    expect(JSON.stringify(out.body)).not.toContain("connection");
    quiet.mockRestore();
  });
});
