/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const redirect = jest.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT:${to}`);
});
jest.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));
const resolveFan = jest.fn();
jest.mock("@/services/pledges/backer", () => ({ resolvePledgeBacker: (_c: unknown, token: string) => resolveFan(token) }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => ({}) }));
const listInbox = jest.fn();
jest.mock("@/services/notifications", () => ({ listInbox: (...a: unknown[]) => listInbox(...a) }));
const loadViewerProfile = jest.fn();
jest.mock("@/app/_shared/lib/viewer/reads", () => ({ loadViewerProfile: (...a: unknown[]) => loadViewerProfile(...a) }));
jest.mock("../../_components/NotificationsInbox", () => ({ NotificationsInbox: () => null }));

import { loadNotificationsInbox } from "../actions";

const TOKEN = "a".repeat(40);
const PAGE = { notifications: [], unread_count: 3, next_cursor: null };

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  requestHeaders = new Headers({ "x-forwarded-for": `71.0.0.${++ipSeq}` });
  resolveFan.mockResolvedValue("fan-1");
  loadViewerProfile.mockResolvedValue({ supabase_user_id: "user-1" });
  listInbox.mockResolvedValue(PAGE);
});

describe("loadNotificationsInbox", () => {
  it("answers the inbox with its first page, both read at once for the fan the token proves", async () => {
    let profileStarted = false;
    listInbox.mockImplementation(async () => {
      // The page read starts without waiting for the profile read (one wave).
      expect(profileStarted).toBe(true);
      return PAGE;
    });
    loadViewerProfile.mockImplementation(() => {
      profileStarted = true;
      return new Promise((resolve) => setTimeout(() => resolve({ supabase_user_id: "user-1" }), 10));
    });
    const view = (await loadNotificationsInbox(TOKEN)) as { props: Record<string, unknown> };
    expect(view.props).toEqual({ supabaseUserId: "user-1", initialPage: PAGE });
    expect(resolveFan).toHaveBeenCalledWith(TOKEN);
    expect(listInbox).toHaveBeenCalledWith("db", { profileId: "fan-1" });
    expect(loadViewerProfile).toHaveBeenCalledWith("fan-1");
  });

  it("sends a visitor with no token, a dead one, or no Supabase user home", async () => {
    await expect(loadNotificationsInbox(null)).rejects.toThrow("NEXT_REDIRECT:/");
    resolveFan.mockResolvedValueOnce(null);
    await expect(loadNotificationsInbox(TOKEN)).rejects.toThrow("NEXT_REDIRECT:/");
    loadViewerProfile.mockResolvedValueOnce({ supabase_user_id: null });
    await expect(loadNotificationsInbox(TOKEN)).rejects.toThrow("NEXT_REDIRECT:/");
  });

  it("a failed page read still answers the inbox, with no page (its retry line)", async () => {
    listInbox.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));
    const logged = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const view = (await loadNotificationsInbox(TOKEN)) as { props: Record<string, unknown> };
    expect(view.props).toEqual({ supabaseUserId: "user-1", initialPage: null });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});
