/** @jest-environment node */
import { loadInviter, recordPageView } from "../actions";

let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const find = jest.fn();
jest.mock("@/services/votes", () => ({ findPublicInviter: (...a: unknown[]) => find(...a) }));
const views = jest.fn();
jest.mock("@/services/nominations", () => ({ recordPageView: (...a: unknown[]) => views(...a) }));
jest.mock("@/services/catalysts", () => ({ recordRally: jest.fn() }));
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: jest.fn() }));
jest.mock("@/app/_shared/favorites/actions", () => ({ setNominationFavorite: jest.fn() }));
jest.mock("@/app/_shared/lib/topicActions", () => ({ toggleTopicVote: jest.fn() }));

const PODCAST = "10000000-0000-4000-8000-000000000001";
const NOMINEE = "10000000-0000-4000-8000-000000000002";

let ip = 0;
beforeEach(() => {
  jest.clearAllMocks();
  requestHeaders = new Headers({ "x-forwarded-for": `70.0.0.${++ip}` });
});

it("rejects a malformed invite code without reading", async () => {
  expect(await loadInviter({ podcastId: PODCAST, nomineeProfileId: NOMINEE, code: "no spaces!" })).toMatchObject({
    success: false,
    error: "invalid_input",
    message: "That invite link is not valid.",
  });
  expect(find).not.toHaveBeenCalled();
});

it("returns the public inviter the service found, for the pair by ids", async () => {
  find.mockResolvedValueOnce({ name: "Maya", avatarUrl: null });
  expect(await loadInviter({ podcastId: PODCAST, nomineeProfileId: NOMINEE, code: "abc123" })).toEqual({
    success: true,
    data: { inviter: { name: "Maya", avatarUrl: null } },
    message: "Invited by a supporter.",
    error: null,
  });
  expect(find).toHaveBeenCalledWith("db", { pair: { podcastId: PODCAST, nomineeProfileId: NOMINEE }, code: "abc123" });
});

it("answers no inviter for an unknown or private code", async () => {
  find.mockResolvedValueOnce(null);
  expect(await loadInviter({ podcastId: PODCAST, nomineeProfileId: NOMINEE, code: "abc123" })).toMatchObject({ success: true, data: { inviter: null } });
});

it("records a page view by the pair's ids", async () => {
  views.mockResolvedValueOnce({ count: 4 });
  expect(await recordPageView({ podcastId: PODCAST, nomineeProfileId: NOMINEE })).toMatchObject({ success: true, data: { count: 4 } });
  expect(views).toHaveBeenCalledWith("db", { pair: { podcastId: PODCAST, nomineeProfileId: NOMINEE } });
  expect(await recordPageView({ podcastId: PODCAST, xHandle: "@ada" })).toMatchObject({ success: false, error: "invalid_input" });
});
