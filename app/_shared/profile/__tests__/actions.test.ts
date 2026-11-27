/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
let identity: { profile_id: string; email: string; x_handle: null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => identity }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const getOwnProfile = jest.fn();
const updateProfile = jest.fn();
jest.mock("@/services/profiles", () => ({
  getOwnProfile: (...a: unknown[]) => getOwnProfile(...a),
  updateProfile: (...a: unknown[]) => updateProfile(...a),
}));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (event: string, props: unknown) => captured(event, props) }));

import { AppError } from "@/lib/errors";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { loadOwnProfile, updateOwnProfile } from "../actions";

const PROFILE = { id: "fan-1", slug: "ada-1", first_name: "Ada" };
const flush = () => Promise.all(afterQueue.splice(0).map((task) => task()));

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  identity = { profile_id: "fan-1", email: "ada@example.com", x_handle: null };
  requestHeaders = new Headers({ "x-forwarded-for": `60.0.0.${++ipSeq}` });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

it("loads the cookie's own profile; signed out is sign_in", async () => {
  getOwnProfile.mockResolvedValueOnce(PROFILE);
  expect(await loadOwnProfile()).toEqual({ success: true, data: PROFILE, error: null });
  expect(getOwnProfile).toHaveBeenCalledWith("db", { profileId: "fan-1" });
  identity = null;
  expect(await loadOwnProfile()).toMatchObject({ success: false, error: "sign_in", message: "Please sign in to edit your profile." });
});

it("saves for the cookie's profile only, then captures the field names (never values)", async () => {
  updateProfile.mockResolvedValueOnce(PROFILE);
  expect(await updateOwnProfile({ surface: "settings", patch: { first_name: "Ada", bio: "Math." } })).toEqual({
    success: true,
    data: PROFILE,
    message: "Profile updated successfully.",
    error: null,
  });
  expect(updateProfile).toHaveBeenCalledWith("db", { profileId: "fan-1", patch: { first_name: "Ada", bio: "Math." }, actor: { profileId: "fan-1" } });
  await flush();
  expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.profile.updated, { surface: "settings", fields: ["first_name", "bio"] });
});

it("refuses an unknown field or a profile id from the browser", async () => {
  expect(await updateOwnProfile({ surface: "settings", patch: { email: "x@y.z" } })).toMatchObject({ success: false, error: "invalid_input" });
  expect(await updateOwnProfile({ surface: "settings", patch: { first_name: "A" }, profileId: "other" })).toMatchObject({ success: false, error: "invalid_input" });
  expect(updateProfile).not.toHaveBeenCalled();
});

it("words the going-public refusals", async () => {
  updateProfile.mockRejectedValueOnce(new AppError("invalid_input", { details: { reason: "x_handle_required" } }));
  expect(await updateOwnProfile({ surface: "settings", patch: { is_public: true } })).toMatchObject({
    success: false,
    message: "You must link your X account to make your profile public.",
  });
  await flush();
  expect(captured).not.toHaveBeenCalled();
});
