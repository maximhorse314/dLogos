/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const resolveFan = jest.fn();
jest.mock("@/services/pledges/backer", () => ({ resolvePledgeBacker: (_c: unknown, token: string) => resolveFan(token) }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => ({}) }));
const listInbox = jest.fn();
const markRead = jest.fn();
const markAllRead = jest.fn();
jest.mock("@/services/notifications", () => ({
  listInbox: (...a: unknown[]) => listInbox(...a),
  markRead: (...a: unknown[]) => markRead(...a),
  markAllRead: (...a: unknown[]) => markAllRead(...a),
}));

import { AppError } from "@/lib/errors";
import { loadInboxPage, markInboxAllRead, markInboxRowRead } from "../inboxActions";

const TOKEN = "a".repeat(40);

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  requestHeaders = new Headers({ "x-forwarded-for": `70.0.0.${++ipSeq}` });
  resolveFan.mockResolvedValue("fan-1");
});

describe("the inbox's Server Actions", () => {
  it("read a page as the fan the token proves, with the cursor", async () => {
    const page = { notifications: [], unread_count: 0, next_cursor: null };
    listInbox.mockResolvedValueOnce(page);
    expect(await loadInboxPage(TOKEN, null)).toEqual({ success: true, data: page, error: null });
    expect(resolveFan).toHaveBeenCalledWith(TOKEN);
    expect(listInbox).toHaveBeenCalledWith("db", { profileId: "fan-1", cursor: null });
    listInbox.mockResolvedValueOnce(page);
    await loadInboxPage(TOKEN, "2026-10-01T00:00:00Z");
    expect(listInbox).toHaveBeenLastCalledWith("db", { profileId: "fan-1", cursor: "2026-10-01T00:00:00Z" });
  });

  it("refuse a missing or dead token without touching the service", async () => {
    expect(await loadInboxPage(undefined, null)).toMatchObject({ success: false, error: "sign_in", message: "Please sign in to see your notifications." });
    resolveFan.mockResolvedValueOnce(null);
    expect(await markInboxAllRead(TOKEN)).toMatchObject({ success: false, error: "sign_in" });
    expect(listInbox).not.toHaveBeenCalled();
    expect(markAllRead).not.toHaveBeenCalled();
  });

  it("validate the cursor and the id", async () => {
    expect(await loadInboxPage(TOKEN, "x".repeat(65))).toMatchObject({ success: false, error: "invalid_input" });
    expect(await markInboxRowRead(TOKEN, -1)).toMatchObject({ success: false, error: "invalid_input", message: "Couldn't mark that as read. Please try again." });
  });

  it("mark one row read, and answer a row that is not the fan's as not_found", async () => {
    markRead.mockResolvedValueOnce({ id: 7, read: true });
    expect(await markInboxRowRead(TOKEN, 7)).toEqual({ success: true, data: { id: 7, read: true }, error: null });
    expect(markRead).toHaveBeenCalledWith("db", { profileId: "fan-1", id: 7 });
    markRead.mockRejectedValueOnce(new AppError("not_found"));
    expect(await markInboxRowRead(TOKEN, 8)).toMatchObject({ success: false, error: "not_found" });
  });

  it("mark all read", async () => {
    markAllRead.mockResolvedValueOnce({ updated_count: 3 });
    expect(await markInboxAllRead(TOKEN)).toEqual({ success: true, data: { updated_count: 3 }, error: null });
  });

  it("keep the route's rate limit (60 a minute)", async () => {
    listInbox.mockResolvedValue({ notifications: [], unread_count: 0, next_cursor: null });
    for (let i = 0; i < 60; i++) await loadInboxPage(TOKEN, null);
    expect(await loadInboxPage(TOKEN, null)).toMatchObject({ success: false, error: "rate_limited" });
  });
});
