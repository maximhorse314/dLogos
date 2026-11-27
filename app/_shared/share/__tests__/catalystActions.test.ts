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
const readPairCatalysts = jest.fn();
const requestCatalystResearch = jest.fn();
const addCatalystByHandle = jest.fn();
const removeAddedCatalyst = jest.fn();
const podcastRole = jest.fn();
jest.mock("@/lib/guard/roles", () => ({ podcastRole: (...a: unknown[]) => podcastRole(...a) }));
jest.mock("@/services/catalysts", () => ({
  readPairCatalysts: (...a: unknown[]) => readPairCatalysts(...a),
  requestCatalystResearch: (...a: unknown[]) => requestCatalystResearch(...a),
  addCatalystByHandle: (...a: unknown[]) => addCatalystByHandle(...a),
  removeAddedCatalyst: (...a: unknown[]) => removeAddedCatalyst(...a),
}));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (...a: unknown[]) => captured(...a) }));
const indexPerson = jest.fn(async (..._a: unknown[]) => true);
jest.mock("@/services/search", () => ({ indexPerson: (...a: unknown[]) => indexPerson(...a) }));
const submitCatalystResearch = jest.fn(async (..._a: unknown[]) => ({ jobId: "j" }));
jest.mock("@/services/opsRunner", () => ({ submitCatalystResearch: (...a: unknown[]) => submitCatalystResearch(...a) }));

import { AppError } from "@/lib/errors";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { addCatalystAction, loadPairCatalystsAction, removeAddedCatalystAction, requestCatalystResearchAction } from "../catalystActions";

const pair = { podcastId: "10000000-0000-4000-8000-000000000001", nominee: "michael-saylor-62a357" };
let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `72.0.0.${++ipSeq}` });
});

describe("the share step's catalyst actions", () => {
  it("reads the nomination's catalysts and research status", async () => {
    readPairCatalysts.mockResolvedValue({ catalysts: [], researchStatus: "running" });
    expect(await loadPairCatalystsAction(pair)).toMatchObject({ success: true, data: { catalysts: [], researchStatus: "running" } });
    expect(readPairCatalysts).toHaveBeenCalledWith("db", pair);
  });

  it("submits a claimed research run to ops-runner after the response, and only a claimed one", async () => {
    requestCatalystResearch.mockResolvedValueOnce({ status: "claimed", nomineeProfileId: "nom-1" });
    expect(await requestCatalystResearchAction(pair)).toEqual({ success: true, data: { status: "claimed" }, message: undefined, error: null });
    expect(submitCatalystResearch).not.toHaveBeenCalled();
    await Promise.all(afterQueue.map((task) => task()));
    expect(submitCatalystResearch).toHaveBeenCalledWith({ podcast_id: pair.podcastId, nominee_profile_id: "nom-1" });

    afterQueue.length = 0;
    requestCatalystResearch.mockResolvedValueOnce({ status: "running", nomineeProfileId: "nom-1" });
    expect((await requestCatalystResearchAction(pair)).data).toEqual({ status: "running" });
    expect(afterQueue).toHaveLength(0);
  });

  it("answers a pairing nobody voted for, and a bad request, without a throw", async () => {
    requestCatalystResearch.mockRejectedValueOnce(new AppError("nomination_not_found"));
    expect(await requestCatalystResearchAction(pair)).toMatchObject({ success: false, error: "nomination_not_found", message: "Couldn't find that nomination." });
    expect(await requestCatalystResearchAction({ podcastId: "nope", nominee: "x" })).toMatchObject({ success: false, error: "invalid_input" });
  });
});

describe("adding a catalyst by X handle (the rally step's +)", () => {
  const TOKEN = "t".repeat(40);
  const HOST = { email: "hal@show.fm", userId: "u-hal" };
  const row = { id: "c-1", name: "Maya Test", profile: { x_handle: "@mayatest" } };
  beforeEach(() => {
    resolveActor.mockResolvedValue(HOST);
    podcastRole.mockResolvedValue("host");
  });

  it("lets through only staff, the show's managers and its hosts, on their access token (the guard's role)", async () => {
    podcastRole.mockResolvedValueOnce(null);
    expect(await addCatalystAction(TOKEN, { ...pair, handle: "@mayatest" })).toMatchObject({ success: false, error: "forbidden", message: "Only the show's hosts can add people to tag for now." });
    expect(podcastRole).toHaveBeenCalledWith("db", { actor: HOST, podcastId: pair.podcastId });
    expect(await addCatalystAction(undefined, { ...pair, handle: "@mayatest" })).toMatchObject({ success: false, error: "sign_in" });
    expect(addCatalystByHandle).not.toHaveBeenCalled();
  });

  it("adds them, says so, captures it and indexes a person it made, after the response", async () => {
    const made = { id: "p-new" };
    addCatalystByHandle.mockResolvedValueOnce({ catalystId: "c-1", added: true, catalyst: row, person: { handle: "@mayatest" }, madePerson: made });
    expect(await addCatalystAction(TOKEN, { ...pair, handle: "MayaTest" })).toMatchObject({
      success: true,
      data: { catalyst: row, added: true },
      message: "Added @mayatest. Everyone sees them within 5 minutes.",
    });
    expect(addCatalystByHandle).toHaveBeenCalledWith("db", { ...pair, handle: "@mayatest", addedByUserId: "u-hal" });
    await Promise.all(afterQueue.map((task) => task()));
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.catalyst.added, { catalyst_id: "c-1", podcast_id: pair.podcastId, handle: "@mayatest", added: true, surface: "rally" });
    expect(indexPerson).toHaveBeenCalledWith(made);
  });

  it("someone already listed, a typo and a bad handle each get their sentence", async () => {
    addCatalystByHandle.mockResolvedValueOnce({ catalystId: "c-1", added: false, catalyst: row, person: { handle: "@mayatest" }, madePerson: null });
    expect((await addCatalystAction(TOKEN, { ...pair, handle: "@mayatest" })).message).toBe("@mayatest is already on the list.");
    addCatalystByHandle.mockRejectedValueOnce(new AppError("x_account_not_found"));
    expect((await addCatalystAction(TOKEN, { ...pair, handle: "@typo" })).message).toBe("We couldn't find @typo on X. Check the handle.");
    expect(await addCatalystAction(TOKEN, { ...pair, handle: "not a handle" })).toMatchObject({ success: false, error: "invalid_input", message: "Enter their X handle, like @name." });
    expect(addCatalystByHandle).toHaveBeenCalledTimes(2);
  });
});

describe("taking back an add (the pill's ×)", () => {
  const TOKEN = "t".repeat(40);
  const CATALYST = "30000000-0000-4000-8000-000000000003";
  const input = { podcastId: pair.podcastId, catalystId: CATALYST };
  beforeEach(() => {
    resolveActor.mockResolvedValue({ email: "hal@show.fm", userId: "u-hal" });
    podcastRole.mockResolvedValue("host");
  });

  it("removes the caller's own add, says so and captures it after the response", async () => {
    removeAddedCatalyst.mockResolvedValueOnce({ catalystId: CATALYST });
    expect(await removeAddedCatalystAction(TOKEN, input)).toMatchObject({ success: true, message: "Removed." });
    expect(removeAddedCatalyst).toHaveBeenCalledWith("db", { catalystId: CATALYST, removedByUserId: "u-hal" });
    await Promise.all(afterQueue.map((task) => task()));
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.catalyst.removed, { catalyst_id: CATALYST, podcast_id: pair.podcastId, surface: "rally" });
  });

  it("someone else's row points to the Admin Hub; a role outside the list never reaches the service", async () => {
    removeAddedCatalyst.mockRejectedValueOnce(new AppError("forbidden"));
    expect((await removeAddedCatalystAction(TOKEN, input)).message).toBe("You can remove only people you added here. Others are removed in the Admin Hub.");
    podcastRole.mockResolvedValueOnce(null);
    expect(await removeAddedCatalystAction(TOKEN, input)).toMatchObject({ success: false, error: "forbidden", message: "Only the show's hosts can add people to tag for now." });
    expect(removeAddedCatalyst).toHaveBeenCalledTimes(1);
  });
});
