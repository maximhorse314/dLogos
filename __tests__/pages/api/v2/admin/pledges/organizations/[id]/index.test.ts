import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/pledges/organizations/[id]/index";

/**
 * WHAT THIS ROUTE MUST REFUSE, tested through the REAL `requirePledgeAdmin` with only
 * `requireAdmin` under it stubbed — mocking the gate itself would leave the route's own
 * bail-out (`if (!gate) return;`) untested, and the first case here is that an unauthorized
 * caller never reaches the row.
 *
 * The rest of the file is about what a strict schema buys: `name` and `ein` are the legal
 * identity (the import dedupes on one, remittance reconciles on the other, and the consent
 * snapshot froze the first into every pledge already made), and a social link is rendered as
 * an `<a href>` on a fan-facing card, so `javascript:` is a stored-XSS vector rather than a
 * typo. Both are silent failure modes without a `.strict()` schema: a rejected key that
 * merely gets dropped saves nothing while reporting success.
 */

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));

jest.mock("@/services/backendAuthService", () => ({
  getBackendSupabaseUser: jest.fn().mockResolvedValue(null),
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
}));

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (error: string, message?: string) => ({ success: false, error, message, data: null }),
}));

import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";

const ORG_ID = "d7edbcc7-0d7f-4491-a583-e02dc99eb07c";

function makeServiceClient() {
  const updates: Array<Record<string, unknown>> = [];
  let updateResult: { data: unknown; error: unknown } = {
    data: { id: ORG_ID, name: "Center for Humane Technology", ein: "82-3492182" },
    error: null,
  };

  const client = {
    from: (_table: string) => {
      const chain: Record<string, unknown> = {
        update: (values: Record<string, unknown>) => {
          updates.push(values);
          return chain;
        },
        eq: () => chain,
        select: () => chain,
        single: async () => ({
          data: updateResult.data
            ? { ...(updateResult.data as Record<string, unknown>), ...updates[updates.length - 1] }
            : null,
          error: updateResult.error,
        }),
      };
      return chain;
    },
  };

  return {
    client,
    updates,
    setUpdateResult: (next: { data: unknown; error: unknown }) => {
      updateResult = next;
    },
  };
}

function grantAdmin(serviceClient: unknown) {
  (requireAdmin as jest.Mock).mockImplementation(async () => ({
    adminEmail: "ops@dlogos.xyz",
    serviceClient,
  }));
}

function patch(body: Record<string, unknown>) {
  return createMocks<NextApiRequest, NextApiResponse>({
    method: "PATCH",
    query: { id: ORG_ID },
    body,
  });
}

describe("PATCH /api/v2/admin/pledges/organizations/[id]", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("answers 401 for an unauthenticated caller and never touches the row", async () => {
    const harness = makeServiceClient();
    (requireAdmin as jest.Mock).mockImplementation(async (_req, res) => {
      res.status(401).json({ success: false, error: "unauthorized" });
      return null;
    });

    const { req, res } = patch({ display_name: "Humane Tech" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(401);
    expect(harness.updates).toHaveLength(0);
  });

  it("saves the curated presentation fields", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = patch({
      display_name: "Humane Tech",
      display_description: "Realigning technology with humanity.",
      long_description: "A longer account of the mission.",
      website_url: "https://www.humanetech.com",
      social_links: [{ name: "X", url: "https://x.com/humanetech" }],
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(harness.updates[0]).toMatchObject({
      display_name: "Humane Tech",
      long_description: "A longer account of the mission.",
      social_links: [{ name: "X", url: "https://x.com/humanetech" }],
    });
    // The row the client renders next comes back from the server, not from the request body.
    expect(res._getJSONData().data).toMatchObject({ id: ORG_ID, display_name: "Humane Tech" });
  });

  it("refuses to edit the legal name", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = patch({ name: "Something Else" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(harness.updates).toHaveLength(0);
  });

  it("refuses to edit the EIN", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = patch({ ein: "00-0000000" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(harness.updates).toHaveLength(0);
  });

  it("refuses an unknown key rather than silently dropping it", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    // A client typo. Without `.strict()` this saves nothing and reports success.
    const { req, res } = patch({ display_desc: "oops" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(harness.updates).toHaveLength(0);
  });

  it("leaves image_url to the image route", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = patch({ image_url: "https://cdn.example/logo.png" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(harness.updates).toHaveLength(0);
  });

  it("rejects a javascript: social link", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = patch({
      social_links: [{ name: "X", url: "javascript:alert(document.cookie)" }],
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(harness.updates).toHaveLength(0);
  });

  it("rejects a data: social link", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = patch({
      social_links: [{ name: "X", url: "data:text/html;base64,PHNjcmlwdD4=" }],
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(harness.updates).toHaveLength(0);
  });

  it("rejects a social link with no label", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = patch({ social_links: [{ name: "   ", url: "https://x.com/humanetech" }] });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(harness.updates).toHaveLength(0);
  });

  it("rejects an extra key inside a social link entry", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = patch({
      social_links: [{ name: "X", url: "https://x.com/humanetech", platform: "x" }],
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(harness.updates).toHaveLength(0);
  });

  it("clears the override when an empty display name is sent", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = patch({ display_name: "" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    // NULL, not "": the row falls back to the legal name rather than rendering a blank.
    expect(harness.updates[0]).toMatchObject({ display_name: null });
  });

  it("answers 404 when the organization is not in the directory", async () => {
    const harness = makeServiceClient();
    harness.setUpdateResult({ data: null, error: null });
    grantAdmin(harness.client);

    const { req, res } = patch({ display_name: "Humane Tech" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(404);
  });

  it("reports a write failure rather than claiming a save", async () => {
    const harness = makeServiceClient();
    harness.setUpdateResult({ data: null, error: { message: "denied" } });
    grantAdmin(harness.client);
    jest.spyOn(console, "error").mockImplementation(() => {});

    const { req, res } = patch({ display_name: "Humane Tech" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(500);
    expect(res._getJSONData().success).toBe(false);
  });
});
