/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const subscribe = jest.fn();
jest.mock("@/services/newsletter", () => ({ subscribe: (...a: unknown[]) => subscribe(...a) }));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (...a: unknown[]) => captured(...a) }));

import { subscribeNewsletter } from "../actions";

const form = (email: string) => {
  const data = new FormData();
  data.set("email", email);
  return data;
};

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  requestHeaders = new Headers({ "x-forwarded-for": `80.0.0.${++ipSeq}` });
});

describe("subscribeNewsletter", () => {
  it("subscribes the trimmed address and captures the outcome on the server", async () => {
    subscribe.mockResolvedValueOnce({ alreadySubscribed: false, contactId: "c1" });
    expect(await subscribeNewsletter(null, form(" fan@example.com "))).toEqual({ success: true, message: "You're subscribed.", error: null, outcome: "subscribed" });
    expect(subscribe).toHaveBeenCalledWith("db", { email: "fan@example.com" });
    await Promise.all(afterQueue.map((t) => t()));
    expect(captured).toHaveBeenCalledWith("landing_v1:newsletter_subscribed", { surface: "footer", outcome: "subscribed" });
  });

  it("says so for an address already on the list", async () => {
    subscribe.mockResolvedValueOnce({ alreadySubscribed: true });
    expect(await subscribeNewsletter(null, form("fan@example.com"))).toMatchObject({ success: true, message: "You're already subscribed.", outcome: "already_subscribed" });
  });

  it("refuses a bad address before Resend, and answers a failure with a message", async () => {
    expect(await subscribeNewsletter(null, form("nope"))).toEqual({ success: false, message: "That doesn't look like an email address.", error: "invalid_input" });
    expect(subscribe).not.toHaveBeenCalled();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    subscribe.mockRejectedValueOnce(new Error("socket hang up"));
    expect(await subscribeNewsletter(null, form("fan@example.com"))).toEqual({ success: false, message: "We couldn't subscribe you. Try again.", error: "internal" });
    expect(afterQueue).toHaveLength(0);
  });

  it("keeps the route's limit (5 a minute per IP)", async () => {
    subscribe.mockResolvedValue({ alreadySubscribed: true });
    for (let i = 0; i < 5; i++) await subscribeNewsletter(null, form("fan@example.com"));
    expect(await subscribeNewsletter(null, form("fan@example.com"))).toMatchObject({ success: false, error: "rate_limited" });
  });
});
