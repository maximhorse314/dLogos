/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/votes", () => ({ findPublicInviter: jest.fn() }));
jest.mock("@/services/nominations", () => ({ recordPageView: jest.fn() }));
const recordRally = jest.fn();
jest.mock("@/services/catalysts", () => ({ recordRally: (...a: unknown[]) => recordRally(...a) }));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (...a: unknown[]) => captured(...a) }));

import { AppError } from "@/lib/errors";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { rallyCatalyst } from "../actions";

const PODCAST = "10000000-0000-4000-8000-000000000001";
const CATALYST = "30000000-0000-4000-8000-000000000003";

let ip = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `74.0.0.${++ip}` });
});

describe("the catalyst rally (services/catalysts recordRally)", () => {
  it("records one rally per browser and captures it on the server", async () => {
    recordRally.mockResolvedValue({ rallyCount: 3, isNew: true });
    expect(await rallyCatalyst({ podcastId: PODCAST, catalystId: CATALYST, browserId: "browser-key-1" })).toEqual({ success: true, data: { rallied: true }, message: undefined, error: null });
    expect(recordRally).toHaveBeenCalledWith("db", { podcastId: PODCAST, catalystId: CATALYST, dedupeKey: "browser-key-1" });
    await Promise.all(afterQueue.map((task) => task()));
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.nominations.catalystRally, { catalyst_id: CATALYST, podcast_id: PODCAST });
  });

  it("refuses a missing catalyst before writing, and words a refused rally", async () => {
    expect(await rallyCatalyst({ podcastId: PODCAST })).toMatchObject({ success: false, error: "invalid_input", message: "Couldn't record your rally." });
    expect(recordRally).not.toHaveBeenCalled();
    recordRally.mockRejectedValue(new AppError("catalyst_not_found"));
    expect(await rallyCatalyst({ podcastId: PODCAST, catalystId: CATALYST })).toMatchObject({ success: false, error: "catalyst_not_found", message: "Couldn't record your rally. Please try again." });
    await Promise.all(afterQueue.map((task) => task()));
    expect(captured).not.toHaveBeenCalled();
  });
});
