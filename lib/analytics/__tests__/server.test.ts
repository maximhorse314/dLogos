const capture = jest.fn();
const flush = jest.fn(async () => {});
jest.mock("posthog-node", () => ({ PostHog: jest.fn(() => ({ capture, flush })) }));
// `after` runs its callback at once; the capture inside awaits the SDK's lazy import, so tests await it.
const mockAfter: unknown[] = [];
jest.mock("next/server", () => ({ after: (fn: () => unknown) => void mockAfter.push(fn()) }));
const afterDone = () => Promise.all(mockAfter.splice(0));

let cookieHeader = "";
jest.mock("next/headers", () => ({
  cookies: async () => ({
    toString: () => cookieHeader,
    get: (name: string) => {
      const m = cookieHeader.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
      return m ? { value: m[1] } : undefined;
    },
  }),
}));

let identity: { profile_id: string; email: string; x_handle: string | null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => identity }));

import { withCapture } from "../server";

const KEY = "phc_test";
const phCookie = (id: string) => `ph_${KEY}_posthog=${encodeURIComponent(JSON.stringify({ distinct_id: id }))}`;

beforeEach(() => {
  process.env.NEXT_PUBLIC_POSTHOG_KEY = KEY;
  capture.mockClear();
  cookieHeader = "";
  identity = null;
});

describe("withCapture", () => {
  it("captures once on success with the browser's distinct id and the viewer's props", async () => {
    cookieHeader = phCookie("browser-123");
    identity = { profile_id: "p1", email: "fan@example.com", x_handle: null };
    const result = await withCapture("nominations_v1:favorite_toggle", { props: () => ({ action: "add" }) }, async () => ({ success: true }));
    await afterDone();
    expect(result).toEqual({ success: true });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture.mock.calls[0][0]).toMatchObject({
      distinctId: "browser-123",
      event: "nominations_v1:favorite_toggle",
      properties: { action: "add", user_id: "p1", user_email: "fan@example.com", $lib_source: "server" },
    });
  });

  it("does not capture a failed result", async () => {
    cookieHeader = phCookie("browser-123");
    await withCapture("e", { props: () => ({}) }, async () => ({ success: false }));
    await afterDone();
    expect(capture).not.toHaveBeenCalled();
  });

  it("skips internal test users", async () => {
    cookieHeader = phCookie("browser-123");
    identity = { profile_id: "p1", email: "qa@dlogos.xyz", x_handle: null };
    await withCapture("e", { props: () => ({}) }, async () => ({ success: true }));
    await afterDone();
    expect(capture).not.toHaveBeenCalled();
  });

  it("falls back to the profile id without a PostHog cookie", async () => {
    identity = { profile_id: "p9", email: "fan@example.com", x_handle: null };
    await withCapture("e", { props: () => ({}) }, async () => ({ success: true }));
    await afterDone();
    expect(capture.mock.calls[0][0].distinctId).toBe("p9");
  });
});
