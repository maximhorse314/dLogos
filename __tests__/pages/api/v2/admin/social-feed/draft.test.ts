import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

const createMessage = jest.fn(() =>
  Promise.resolve({ content: [{ type: "text", text: "200 votes and climbing. Help get Saylor on JRE." }] })
);
jest.mock("@anthropic-ai/sdk", () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ messages: { create: createMessage } })),
}));

jest.mock("@/admin-legacy/lib/social-feed/nominationContext", () => ({
  fetchNominationContext: jest.fn(() => Promise.resolve({
    podcastSlug: "jre", xHandle: "saylor", guestName: "Michael Saylor",
    podcastName: "The Joe Rogan Experience", guestImageUrl: null, podcastImageUrl: null, voteCount: 1200,
  })),
}));
jest.mock("@/admin-legacy/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient: { from: jest.fn() } })),
}));

import handler from "@/legacy/to-port/api/v2/admin/social-feed/draft";

describe("POST /api/v2/admin/social-feed/draft", () => {
  const ORIGINAL_ENV = process.env;
  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...ORIGINAL_ENV, ANTHROPIC_API_KEY: "test-key" };
  });
  afterAll(() => { process.env = ORIGINAL_ENV; });

  it("returns Sonnet copy (no hashtags) + the moment's own card first, then the campaign cards", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { podcastSlug: "jre", xHandle: "saylor", moment: { momentType: "milestone", momentKey: "milestone:1000", payload: { threshold: 1000, current_count: 1200 } } },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data).toMatchObject({
      text: "200 votes and climbing. Help get Saylor on JRE.",
      hashtags: [],
    });
    expect(body.data.cards.map((c: { kind: string }) => c.kind)).toEqual(["nomination-milestone", "nomination-default", "nomination-invitation"]);
    expect(body.data.cards[0].data).toMatchObject({ votes: 1200, guest: { name: "Michael Saylor" }, podcast: { name: "The Joe Rogan Experience" } });
    expect(createMessage).toHaveBeenCalledTimes(1);
  });

  it("500s when the Anthropic key is missing", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { podcastSlug: "jre", xHandle: "saylor", moment: { momentType: "generic", momentKey: "manual:x", payload: { headline: "H", body: "B" } } },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(500);
  });
});
