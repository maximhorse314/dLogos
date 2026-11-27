import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import listCreateHandler from "@/legacy/to-port/api/v2/admin/api-tokens/index";
import revokeHandler from "@/legacy/to-port/api/v2/admin/api-tokens/[id]";
import { hashPartnerToken, PARTNER_TOKEN_PREFIX } from "@/services/partnerTokens";

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(),
}));

import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";

const mockGate = requireAdmin as jest.Mock;

type TableResult = { data?: unknown; error?: unknown; count?: number | null };

function makeClient(plan: Record<string, TableResult[]>) {
  const writes: Array<{ table: string; op: string; values: any }> = [];
  const client = {
    from: (table: string) => {
      const next = () => {
        const q = plan[table] ?? [];
        return q.length > 1
          ? q.shift()!
          : q[0] ?? { data: null, error: null, count: null };
      };
      const chain: any = {};
      for (const m of ["select", "eq", "is", "gte", "order", "limit"]) {
        chain[m] = () => chain;
      }
      chain.insert = (values: any) => {
        writes.push({ table, op: "insert", values });
        return chain;
      };
      chain.update = (values: any) => {
        writes.push({ table, op: "update", values });
        return chain;
      };
      chain.maybeSingle = () => Promise.resolve(next());
      chain.single = () => Promise.resolve(next());
      chain.then = (f: any, r: any) => Promise.resolve(next()).then(f, r);
      return chain;
    },
  };
  return { client, writes };
}

function gateWith(client: unknown) {
  mockGate.mockResolvedValue({
    adminEmail: "admin@dlogos.xyz",
    adminUserId: null,
    serviceClient: client,
  });
}

beforeEach(() => jest.clearAllMocks());

describe("POST /api/v2/admin/api-tokens", () => {
  it("mints a token, returns the plaintext ONCE, and stores only the hash", async () => {
    const { client, writes } = makeClient({
      partner_api_tokens: [
        {
          data: {
            id: "tok-1",
            name: "Clipper",
            token_prefix: "dlg_pt_ab",
            daily_request_cap: 25,
            created_at: "now",
          },
          error: null,
        },
      ],
    });
    gateWith(client);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { name: "Clipper" },
    });
    await listCreateHandler(req, res);

    expect(res._getStatusCode()).toBe(201);
    const body = JSON.parse(res._getData());
    expect(body.data.token.startsWith(PARTNER_TOKEN_PREFIX)).toBe(true);

    const inserted = writes[0].values;
    // The row carries the hash of the returned plaintext - and never the
    // plaintext itself, which exists only in this one response.
    expect(inserted.token_hash).toBe(hashPartnerToken(body.data.token));
    expect(inserted.token).toBeUndefined();
    expect(inserted.created_by).toBe("admin@dlogos.xyz");
    expect(inserted.daily_request_cap).toBe(25);
  });

  it("rejects a blank name", async () => {
    const { client, writes } = makeClient({});
    gateWith(client);
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { name: "   " },
    });
    await listCreateHandler(req, res);
    expect(res._getStatusCode()).toBe(400);
    expect(writes).toEqual([]);
  });

  it("does nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { client, writes } = makeClient({});
    gateWith(client);
    mockGate.mockResolvedValue(null);
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { name: "Clipper" },
    });
    await listCreateHandler(req, res);
    expect(writes).toEqual([]);
  });
});

describe("GET /api/v2/admin/api-tokens", () => {
  it("lists tokens with a rolling-24h usage count", async () => {
    const { client } = makeClient({
      partner_api_tokens: [
        {
          data: [
            { id: "tok-1", name: "Clipper", token_prefix: "dlg_pt_ab", revoked_at: null },
            { id: "tok-2", name: "Idle", token_prefix: "dlg_pt_cd", revoked_at: null },
          ],
          error: null,
        },
      ],
      partner_api_requests: [
        { data: [{ token_id: "tok-1" }, { token_id: "tok-1" }], error: null },
      ],
    });
    gateWith(client);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET" });
    await listCreateHandler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const { tokens } = JSON.parse(res._getData()).data;
    expect(tokens[0].requests_24h).toBe(2);
    expect(tokens[1].requests_24h).toBe(0);
  });
});

describe("DELETE /api/v2/admin/api-tokens/[id]", () => {
  const ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

  it("revokes a live token", async () => {
    const { client, writes } = makeClient({
      partner_api_tokens: [{ data: { id: ID }, error: null }],
    });
    gateWith(client);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "DELETE",
      query: { id: ID },
    });
    await revokeHandler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(writes[0].op).toBe("update");
    expect(writes[0].values.revoked_at).toBeTruthy();
  });

  it("404s an unknown id but succeeds on an already-revoked one", async () => {
    const { client } = makeClient({
      partner_api_tokens: [
        { data: null, error: null },
        { data: null, error: null },
      ],
    });
    gateWith(client);
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "DELETE",
      query: { id: ID },
    });
    await revokeHandler(req, res);
    expect(res._getStatusCode()).toBe(404);

    // Already revoked: the update matches nothing but the row exists.
    const { client: client2 } = makeClient({
      partner_api_tokens: [
        { data: null, error: null },
        { data: { id: ID }, error: null },
      ],
    });
    gateWith(client2);
    const { req: req2, res: res2 } = createMocks<NextApiRequest, NextApiResponse>({
      method: "DELETE",
      query: { id: ID },
    });
    await revokeHandler(req2, res2);
    expect(res2._getStatusCode()).toBe(200);
  });
});
