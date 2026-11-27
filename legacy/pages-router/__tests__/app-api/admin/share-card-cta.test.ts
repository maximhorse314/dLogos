import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/share-card-cta/handler";

let stored: unknown = null;
const upserts: Array<Record<string, unknown>> = [];
let readError: { message: string } | null = null;

const fromMock = jest.fn(() => ({
  select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: stored === null ? null : { value: stored }, error: readError }) }) }),
  upsert: async (row: Record<string, unknown>) => {
    upserts.push(row);
    return { error: null };
  },
}));

jest.mock("@/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient: { from: fromMock } })),
}));

async function call(method: "GET" | "PUT", body?: unknown) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method, body: body as Record<string, unknown> });
  await handler(req, res);
  return { status: res._getStatusCode(), json: JSON.parse(res._getData()) };
}

beforeEach(() => {
  stored = null;
  readError = null;
  upserts.length = 0;
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("/api/v2/admin/share-card-cta", () => {
  it("GET answers the empty config when nothing is stored", async () => {
    const { status, json } = await call("GET");
    expect(status).toBe(200);
    expect(json.data.config).toEqual({ defaults: {}, templates: {} });
  });

  it("GET 500s on a driver error rather than answering empty", async () => {
    readError = { message: "boom" };
    const { status, json } = await call("GET");
    expect(status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.error).not.toContain("boom");
  });

  it("PUT stores the config, dropping templates with nothing set", async () => {
    const { status, json } = await call("PUT", {
      defaults: { label: "Vote now" },
      templates: { "podcast-board": { style: "gold", url: "https://dlogos.xyz/jre" }, "podcast-wall": {} },
    });
    expect(status).toBe(200);
    expect(json.message).toBe("CTA settings saved.");
    const saved = { defaults: { label: "Vote now" }, templates: { "podcast-board": { style: "gold", url: "https://dlogos.xyz/jre" } } };
    expect(json.data.config).toEqual(saved);
    expect(upserts).toEqual([{ key: "share_card_cta", value: JSON.stringify(saved) }]);
  });

  it("PUT rejects an unknown template and an invalid field", async () => {
    const unknown = await call("PUT", { defaults: {}, templates: { "podcast-nope": { label: "x" } } });
    expect(unknown.status).toBe(400);
    expect(unknown.json.error).toContain("unknown_template");
    const bad = await call("PUT", { defaults: { url: "not a url" }, templates: {} });
    expect(bad.status).toBe(400);
    expect(bad.json.message).toBe("Those CTA settings aren't valid.");
    expect(upserts).toEqual([]);
  });
});
