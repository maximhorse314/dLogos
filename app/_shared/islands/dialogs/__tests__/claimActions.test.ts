/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("next/server", () => ({ after: () => undefined }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const countPodcastActivity = jest.fn();
jest.mock("@/services/discovery", () => ({ countPodcastActivity: (...a: unknown[]) => countPodcastActivity(...a) }));
jest.mock("@/services/feedback", () => ({ recordInquiry: jest.fn(), postInquiry: jest.fn() }));
jest.mock("@/app/_shared/lib/inquiries", () => ({ requestSender: async () => ({}) }));

import { loadClaimActivity } from "../claimActions";

const POD = "11111111-1111-4111-8111-111111111111";
const ACTIVITY = { votes: 12, nominations: 3, statements: 1, questions: 2 };

let ipSeq = 0;
beforeEach(() => {
  countPodcastActivity.mockReset();
  requestHeaders = new Headers({ "x-forwarded-for": `40.0.0.${++ipSeq}` });
});

describe("loadClaimActivity", () => {
  it("answers the show's activity (services/discovery countPodcastActivity)", async () => {
    countPodcastActivity.mockResolvedValueOnce(new Map([[POD, ACTIVITY]]));
    expect(await loadClaimActivity(POD)).toMatchObject({ success: true, data: ACTIVITY, error: null });
    expect(countPodcastActivity).toHaveBeenCalledWith("db", [POD]);
  });

  it("refuses an id that is not a show's, and a show with no row", async () => {
    expect(await loadClaimActivity("not-a-uuid")).toMatchObject({ success: false, error: "invalid_input", message: "That show couldn't be found." });
    countPodcastActivity.mockResolvedValueOnce(new Map());
    expect(await loadClaimActivity(POD)).toMatchObject({ success: false, error: "not_found", message: "That show couldn't be found." });
  });

  it("says so when the read fails (reported, never shown)", async () => {
    const logged = jest.spyOn(console, "error").mockImplementation(() => undefined);
    countPodcastActivity.mockRejectedValueOnce(new Error("connection reset"));
    expect(await loadClaimActivity(POD)).toMatchObject({ success: false, error: "internal", message: "The show's activity isn't available right now." });
    logged.mockRestore();
  });

  it("is rate limited (30 a minute per IP)", async () => {
    countPodcastActivity.mockResolvedValue(new Map([[POD, ACTIVITY]]));
    for (let i = 0; i < 30; i++) await loadClaimActivity(POD);
    expect(await loadClaimActivity(POD)).toMatchObject({ success: false, error: "rate_limited" });
  });
});
