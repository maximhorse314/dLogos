/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const recordInquiry = jest.fn();
const postInquiry = jest.fn(async () => true);
jest.mock("@/services/feedback", () => ({
  recordInquiry: (...a: unknown[]) => recordInquiry(...a),
  postInquiry: (...a: unknown[]) => postInquiry(...(a as [])),
}));
const captureServerEvent = jest.fn(async () => undefined);
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: (...a: unknown[]) => captureServerEvent(...(a as [])) }));
const META = { profileId: null, pageUrl: "https://dlogos.xyz/sponsors", ip: "1.2.3.4, 10.0.0.1", userAgent: "jest-agent", user: null };
jest.mock("@/app/_shared/lib/inquiries", () => ({ requestSender: async () => META }));

import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { sendSponsorBrief } from "../actions";
import { SPONSOR_CONTACT_EMAIL } from "../brief";

const BRIEF = {
  brand: "Acme",
  website: "acme.test",
  name: "Ann",
  email: "ann@acme.test",
  budget: null,
  tier: "gold",
  topics: [],
  conversation: "",
  nominationHref: null,
  message: "Hello",
  source: "form",
};

let ipSeq = 0;
let errorLog: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `20.0.0.${++ipSeq}` });
  errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("sendSponsorBrief (the reference Server Action)", () => {
  it("records the inquiry, answers the success envelope, and only then posts to Slack and captures", async () => {
    recordInquiry.mockResolvedValueOnce({ id: "f1", kind: "sponsor_brief" });
    expect(await sendSponsorBrief(BRIEF)).toEqual({ success: true, data: { kind: "sponsor_brief" }, message: "Brief sent. We'll reply within a business day.", error: null });
    expect(recordInquiry).toHaveBeenCalledWith("db", {
      kind: "sponsor_brief",
      comment: expect.stringContaining("Acme"),
      from: META,
    });
    expect(postInquiry).not.toHaveBeenCalled();
    expect(captureServerEvent).not.toHaveBeenCalled();
    await Promise.all(afterQueue.map((task) => task()));
    expect(postInquiry).toHaveBeenCalledWith("sponsor_brief", expect.stringContaining("Acme"), META);
    expect(captureServerEvent).toHaveBeenCalledWith(ANALYTICS_EVENTS.sponsors.briefSubmitted, {
      source: "form",
      tier: "gold",
      budget: null,
      topics_count: 0,
      has_conversation: false,
      has_nomination: false,
      has_message: true,
    });
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("refuses a brief without a brand or email with its own sentence, writing nothing", async () => {
    expect(await sendSponsorBrief({ ...BRIEF, email: "nope" })).toEqual({ success: false, data: null, error: "invalid_input", message: "Add your brand and an email we can reply to." });
    expect(recordInquiry).not.toHaveBeenCalled();
  });

  it("a failed insert: reported once, the brief's fallback sentence, no Slack and no capture", async () => {
    recordInquiry.mockRejectedValueOnce(new Error("connection reset"));
    expect(await sendSponsorBrief(BRIEF)).toEqual({
      success: false,
      data: null,
      error: "internal",
      message: `We couldn't send your brief. Email ${SPONSOR_CONTACT_EMAIL} and we'll take it from there.`,
    });
    expect(afterQueue).toHaveLength(0);
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  it("is under the feedback route's limit, five a minute per IP", async () => {
    recordInquiry.mockResolvedValue({ id: "f", kind: "sponsor_brief" });
    for (let i = 0; i < 5; i++) expect((await sendSponsorBrief(BRIEF)).success).toBe(true);
    expect(await sendSponsorBrief(BRIEF)).toMatchObject({ success: false, error: "rate_limited", message: "Too many requests. Please try again later." });
  });
});
