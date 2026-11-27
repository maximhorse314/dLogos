/** @jest-environment node */

jest.mock("next/headers", () => ({
  headers: async () => new Headers({ referer: "https://dlogos.xyz/explore", "user-agent": "jest-agent" }),
}));

import { requestSender } from "../inquiries";

describe("requestSender", () => {
  it("names an anonymous visitor from the request's page and agent, and guard's IP", async () => {
    expect(await requestSender({ viewer: null, ip: "1.2.3.4" })).toEqual({
      profileId: null,
      pageUrl: "https://dlogos.xyz/explore",
      userAgent: "jest-agent",
      ip: "1.2.3.4",
      user: null,
    });
  });

  it("names the signed-in fan by their identity cookie", async () => {
    const viewer = { profile_id: "p1", email: "fan@example.com", x_handle: "@fan" };
    expect(await requestSender({ viewer, ip: "1.2.3.4" })).toMatchObject({ profileId: "p1", user: { email: "fan@example.com", name: "@fan" } });
  });
});
