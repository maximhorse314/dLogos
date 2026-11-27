/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => ({}) }));
const resolveActor = jest.fn();
jest.mock("@/services/admin/actor", () => ({ resolveActor: (_client: unknown, authorization: string) => resolveActor(authorization) }));
jest.mock("@/services/pledges/backer", () => ({ resolvePledgeBacker: jest.fn() }));
const catalysts = { inviteCatalyst: jest.fn(), listCatalystInvites: jest.fn(), setCatalystClaimed: jest.fn(), removeCatalyst: jest.fn() };
jest.mock("@/services/catalysts", () => ({
  inviteCatalyst: (...a: unknown[]) => catalysts.inviteCatalyst(...a),
  listCatalystInvites: (...a: unknown[]) => catalysts.listCatalystInvites(...a),
  setCatalystClaimed: (...a: unknown[]) => catalysts.setCatalystClaimed(...a),
  removeCatalyst: (...a: unknown[]) => catalysts.removeCatalyst(...a),
}));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (...a: unknown[]) => captured(...a) }));
const indexPerson = jest.fn(async (..._a: unknown[]) => true);
jest.mock("@/services/search", () => ({ indexPerson: (...a: unknown[]) => indexPerson(...a) }));

import { AppError } from "@/lib/errors";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { hubCatalystsAction, inviteCatalystAction, removeCatalystAction, setCatalystChampionAction } from "../catalystActions";

const TOKEN = "t".repeat(40);
const PODCAST = "10000000-0000-4000-8000-000000000001";
const NOMINEE = "20000000-0000-4000-8000-000000000002";
const CATALYST = "30000000-0000-4000-8000-000000000003";
const ADMIN = { profileId: "admin-1", email: "ops@dlogos.xyz" };

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `73.0.0.${++ipSeq}` });
  resolveActor.mockResolvedValue(ADMIN);
});
const runAfter = () => Promise.all(afterQueue.map((task) => task()));

describe("the catalyst admin actions (dLogos admins only, on the access token)", () => {
  it("refuse a missing token as an expired session, and a non-dLogos address", async () => {
    expect(await hubCatalystsAction(undefined, { podcastId: PODCAST, profileId: NOMINEE })).toMatchObject({ success: false, error: "sign_in", message: "Your session has expired. Sign out and sign in again." });
    resolveActor.mockResolvedValueOnce({ profileId: "fan", email: "fan@example.com" });
    expect(await removeCatalystAction(TOKEN, CATALYST)).toMatchObject({ success: false, error: "forbidden", message: "This account is not an admin. Sign in with a dLogos address." });
    expect(catalysts.removeCatalyst).not.toHaveBeenCalled();
  });

  it("list a nomination's invites", async () => {
    catalysts.listCatalystInvites.mockResolvedValue({ catalysts: [] });
    expect(await hubCatalystsAction(TOKEN, { podcastId: PODCAST, profileId: NOMINEE })).toMatchObject({ success: true, data: { catalysts: [] } });
    expect(catalysts.listCatalystInvites).toHaveBeenCalledWith("db", { podcastId: PODCAST, nomineeProfileId: NOMINEE });
    expect(await hubCatalystsAction(TOKEN, { podcastId: "nope" })).toMatchObject({ success: false, error: "invalid_input", message: "That nomination is not valid." });
  });

  it("invite: the reply's draft, the capture, and a person it made indexed after the response; the made row stays off the reply", async () => {
    const made = { id: "p-new", slug: "nora-quinn-1a2b3c" };
    catalysts.inviteCatalyst.mockResolvedValue({ catalystId: CATALYST, created: true, newInvite: true, person: { handle: "@noraquinn" }, madePerson: made, refCode: "abc", invitePath: "/c/x", inviteUrl: "u", replyDraft: "d" });
    const result = await inviteCatalystAction(TOKEN, { podcast_id: PODCAST, nominee_profile_id: NOMINEE, handle: "@noraquinn" }, "hub");
    expect(result).toMatchObject({ success: true, message: "Invite created.", data: { catalystId: CATALYST, replyDraft: "d" } });
    expect(result.data).not.toHaveProperty("madePerson");
    await runAfter();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.catalyst.inviteCreated, { catalyst_id: CATALYST, handle: "@noraquinn", created: true, by: "handle", from: "hub" });
    expect(indexPerson).toHaveBeenCalledWith(made);
  });

  it("invite: the refusals name the handle", async () => {
    catalysts.inviteCatalyst.mockRejectedValueOnce(new AppError("x_account_not_found", { details: { handle: "@typo" } }));
    expect(await inviteCatalystAction(TOKEN, { podcast_id: PODCAST, nominee_profile_id: NOMINEE, handle: "@typo" }, "link")).toMatchObject({ success: false, message: "We couldn't find @typo on X. Check the handle, or paste a link to their post." });
    catalysts.inviteCatalyst.mockRejectedValueOnce(new AppError("handle_mismatch", { details: { postAuthor: "@a", given: "@b" } }));
    expect((await inviteCatalystAction(TOKEN, { podcast_id: PODCAST, nominee_profile_id: NOMINEE, handle: "@b", post_url: "https://x.com/a/status/1" }, "hub")).message).toBe("That post is by @a, not @b.");
    expect(await inviteCatalystAction(TOKEN, { podcast_id: PODCAST, nominee_profile_id: NOMINEE }, "hub")).toMatchObject({ success: false, error: "invalid_input" });
  });

  it("mark, unmark and remove", async () => {
    catalysts.setCatalystClaimed.mockResolvedValueOnce({ catalystId: CATALYST, claimed: true, already: false });
    expect(await setCatalystChampionAction(TOKEN, CATALYST, { claimed: true })).toMatchObject({ success: true, message: "Marked as claimed. They show under Championed by now.", data: { catalystId: CATALYST, claimed: true } });
    catalysts.setCatalystClaimed.mockRejectedValueOnce(new AppError("catalyst_not_found"));
    expect(await setCatalystChampionAction(TOKEN, CATALYST, { claimed: false })).toMatchObject({ success: false, error: "catalyst_not_found", message: "That catalyst no longer exists." });
    catalysts.removeCatalyst.mockResolvedValueOnce({ catalystId: CATALYST });
    expect(await removeCatalystAction(TOKEN, CATALYST)).toMatchObject({ success: true, message: "Removed. Their credit and rally link are gone." });
  });
});
