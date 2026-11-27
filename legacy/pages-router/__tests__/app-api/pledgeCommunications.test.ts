/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/pledges/[id]/communications/route";

/**
 * Lives under `__tests__/` rather than beside the route: anything under `pages/`
 * with a page extension becomes a ROUTE, and a test file there ships as one. It
 * broke develop's Vercel build once already (fixed in 1b519e89a).
 *
 * Contract test for the D10 read — "readable from the dashboard even if email
 * never sends". Two properties matter more than the happy path: it is scoped to
 * the backer, and it never hands back a body column.
 */

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
  createBackendSupabaseClient: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(async () => ({ success: true })),
}));

jest.mock("@/lib/pledging/http", () => ({
  getAuthenticatedProfileId: jest.fn(),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const mockClient = createBackendServiceRoleClient as jest.Mock;
const mockProfileId = getAuthenticatedProfileId as jest.Mock;

const OWNER = "10000000-0000-4000-8000-000000000001";
const OTHER = "10000000-0000-4000-8000-000000000002";
const PLEDGE = "44444444-4444-4444-8444-444444444444";

const COMM_ROW = {
  id: "c1",
  kind: "pledge_affirmed",
  subject: "Your pledge is recorded",
  status: "accepted",
  attempts: 1,
  created_at: "2026-08-12T00:00:00.000Z",
  accepted_at: "2026-08-12T00:00:05.000Z",
  suppression_reason: null,
};

/** Captures the select string so the test can assert the allow-list, not the mock. */
function makeClient(opts: {
  backerId?: string | null;
  pledgeMissing?: boolean;
  pledgeError?: unknown;
  rows?: unknown[];
  rowsError?: unknown;
}) {
  const captured: { selects: string[]; eq: Array<[string, unknown]> } = { selects: [], eq: [] };

  const from = jest.fn((table: string) => {
    if (table === "podcast_pledges") {
      const builder: Record<string, unknown> = {};
      Object.assign(builder, {
        select: jest.fn(() => builder),
        eq: jest.fn(() => builder),
        maybeSingle: jest.fn(async () => ({
          data: opts.pledgeMissing
            ? null
            : { id: PLEDGE, backer_id: opts.backerId ?? OWNER },
          error: opts.pledgeError ?? null,
        })),
      });
      return builder;
    }
    const builder: Record<string, unknown> = {};
    Object.assign(builder, {
      select: jest.fn((cols: string) => {
        captured.selects.push(cols);
        return builder;
      }),
      eq: jest.fn((col: string, val: unknown) => {
        captured.eq.push([col, val]);
        return builder;
      }),
      order: jest.fn(async () => ({ data: opts.rows ?? [COMM_ROW], error: opts.rowsError ?? null })),
    });
    return builder;
  });

  return { client: { from }, captured };
}

function call(query: Record<string, string> = { id: PLEDGE }) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET", query });
  return { req, res };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockProfileId.mockResolvedValue(OWNER);
});

describe("GET /api/v2/pledges/[id]/communications — self-scoping", () => {
  it("returns the backer's own receipts", async () => {
    const { client } = makeClient({ backerId: OWNER });
    mockClient.mockReturnValue(client);
    const { req, res } = call();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.communications).toHaveLength(1);
  });

  it("refuses another backer's pledge with a stable code and a fan-readable message", async () => {
    const { client } = makeClient({ backerId: OTHER });
    mockClient.mockReturnValue(client);
    const { req, res } = call();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(403);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("pledge_not_yours");
    expect(body.message).toBe("That pledge is not on your account.");
  });

  it("answers a missing pledge identically to someone else's", async () => {
    // Distinguishing them would let anyone holding an id learn whether it exists.
    const { client } = makeClient({ pledgeMissing: true });
    mockClient.mockReturnValue(client);
    const { req, res } = call();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(403);
    expect(JSON.parse(res._getData()).error).toBe("pledge_not_yours");
  });

  it("never reads the communications table when the pledge is not the caller's", async () => {
    const { client, captured } = makeClient({ backerId: OTHER });
    mockClient.mockReturnValue(client);
    const { req, res } = call();

    await handler(req, res);

    // Ownership is settled before any receipt is fetched, so a refusal cannot
    // leak through a filtered read that happened anyway.
    expect(captured.selects).toHaveLength(0);
  });

  it("401s a signed-out caller rather than reporting it as a bad request", async () => {
    mockProfileId.mockRejectedValue(new Error("Auth error"));
    const { client } = makeClient({});
    mockClient.mockReturnValue(client);
    const { req, res } = call();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(401);
    expect(JSON.parse(res._getData()).error).toBe("authentication_required");
  });
});

describe("GET /api/v2/pledges/[id]/communications — the body columns stay server-side", () => {
  it("selects only the summary fields", async () => {
    const { client, captured } = makeClient({ backerId: OWNER });
    mockClient.mockReturnValue(client);
    const { req, res } = call();

    await handler(req, res);

    const select = captured.selects.join(" ");
    // The frozen bodies are the legal artifact a dispute reads. The subject plus
    // the status answer what this surface is for.
    expect(select).not.toContain("body_html");
    expect(select).not.toContain("body_text");
    expect(select).not.toContain("render_snapshot");
    expect(select).not.toContain("content_hash");
    // Raw provider text, truncated at 500 chars. Nothing renders it and the fan
    // list explains a failure with the attempt count instead, so it does not go
    // on a fan-facing wire at all.
    expect(select).not.toContain("last_error");
    expect(select).toContain("subject");
    expect(select).toContain("status");
    expect(select).toContain("suppression_reason");
  });

  it("scopes the read to the pledge in the path", async () => {
    const { client, captured } = makeClient({ backerId: OWNER });
    mockClient.mockReturnValue(client);
    const { req, res } = call();

    await handler(req, res);

    expect(captured.eq).toContainEqual(["pledge_id", PLEDGE]);
  });
});

describe("GET /api/v2/pledges/[id]/communications — failures are stated", () => {
  it("does not report a read failure as an empty receipt list", async () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeClient({ backerId: OWNER, rowsError: { message: "boom" } });
    mockClient.mockReturnValue(client);
    const { req, res } = call();

    await handler(req, res);

    // An empty list means "nothing was queued". A failed read must not say that.
    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("communications_read_failed");
    expect(body.message).toBeTruthy();
    spy.mockRestore();
  });

  it("returns an empty list when there genuinely are none", async () => {
    const { client } = makeClient({ backerId: OWNER, rows: [] });
    mockClient.mockReturnValue(client);
    const { req, res } = call();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.communications).toEqual([]);
  });

  it("rejects a request with no pledge id", async () => {
    const { client } = makeClient({});
    mockClient.mockReturnValue(client);
    const { req, res } = call({});

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).error).toBe("pledge_id_required");
  });
});
