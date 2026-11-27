import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/pledges/organizations/[id]/image";

/**
 * The gate is exercised through the REAL `requirePledgeAdmin`, with only `requireAdmin` under it
 * stubbed. Mocking `requirePledgeAdmin` itself would leave the route's actual bail-out contract
 * (`if (!gate) return;`) untested — and the whole point of these two cases is that an unauthorized
 * caller never reaches storage or the row.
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
const PUBLIC_BASE = "https://project.supabase.co/storage/v1/object/public/org-logos";

/** A real PNG signature followed by filler, so the route's magic-byte check sees a genuine PNG. */
function pngBytes(byteLength = 64): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, Buffer.alloc(Math.max(0, byteLength - signature.length), 0x20)]);
}

function makeServiceClient() {
  const uploads: Array<{ path: string; contentType: string; size: number }> = [];
  const updates: Array<Record<string, unknown>> = [];
  const createdBuckets: string[] = [];
  let bucketExists = true;
  let updateResult: { data: unknown; error: unknown } = {
    data: { id: ORG_ID, name: "Center for Humane Technology", image_url: null },
    error: null,
  };

  const client = {
    storage: {
      getBucket: jest.fn(async (id: string) => ({
        data: bucketExists ? { id, name: id, public: true } : null,
        error: null,
      })),
      createBucket: jest.fn(async (id: string) => {
        createdBuckets.push(id);
        bucketExists = true;
        return { data: { name: id }, error: null };
      }),
      from: (bucket: string) => ({
        upload: jest.fn(async (path: string, body: Buffer, options: { contentType: string }) => {
          uploads.push({ path, contentType: options.contentType, size: body.length });
          return { data: { path }, error: null };
        }),
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `${PUBLIC_BASE.replace("org-logos", bucket)}/${path}` },
        }),
      }),
    },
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
    uploads,
    updates,
    createdBuckets,
    setBucketMissing: () => {
      bucketExists = false;
    },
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

function post(body: Record<string, unknown>) {
  return createMocks<NextApiRequest, NextApiResponse>({
    method: "POST",
    query: { id: ORG_ID },
    body,
  });
}

describe("POST /api/v2/admin/pledges/organizations/[id]/image", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("answers 401 for an unauthenticated caller and never touches storage", async () => {
    const harness = makeServiceClient();
    (requireAdmin as jest.Mock).mockImplementation(async (_req, res) => {
      res.status(401).json({ success: false, error: "Authentication required" });
      return null;
    });

    const { req, res } = post({ image_url: "https://example.com/logo.png" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(401);
    expect(harness.updates).toHaveLength(0);
  });

  it("answers 403 for a signed-in non-admin", async () => {
    (requireAdmin as jest.Mock).mockImplementation(async (_req, res) => {
      res.status(403).json({ success: false, error: "Admin access required" });
      return null;
    });

    const { req, res } = post({ image_url: "https://example.com/logo.png" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(403);
  });

  it("writes the row from an { image_url } body without uploading anything", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({ image_url: "https://cdn.example.com/cht.png" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(harness.uploads).toHaveLength(0);
    expect(harness.updates[0]).toMatchObject({ image_url: "https://cdn.example.com/cht.png" });
    expect(res._getJSONData().data.image_url).toBe("https://cdn.example.com/cht.png");
  });

  it("rejects an image_url that is not a URL", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({ image_url: "humanetech.com/logo.png" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(harness.updates).toHaveLength(0);
  });

  it("uploads a PNG to org-logos and stores OUR public URL on the row", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({
      filename: "cht mark.png",
      data: pngBytes().toString("base64"),
      content_type: "image/png",
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(harness.uploads).toHaveLength(1);
    expect(harness.uploads[0].path).toMatch(new RegExp(`^${ORG_ID}/\\d+-cht_mark\\.png$`));
    expect(harness.uploads[0].contentType).toBe("image/png");

    const written = harness.updates[0].image_url as string;
    expect(written).toContain("/org-logos/");
    expect(written).toContain(ORG_ID);
  });

  it("creates the org-logos bucket when the migration has not been applied", async () => {
    const harness = makeServiceClient();
    harness.setBucketMissing();
    grantAdmin(harness.client);

    const { req, res } = post({
      filename: "logo.png",
      data: pngBytes().toString("base64"),
      content_type: "image/png",
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(harness.createdBuckets).toEqual(["org-logos"]);
  });

  it("refuses a content type outside PNG / JPEG / WebP / SVG", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({
      filename: "logo.gif",
      data: pngBytes().toString("base64"),
      content_type: "image/gif",
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(res._getJSONData().error).toBe("unsupported_image_type");
    expect(harness.uploads).toHaveLength(0);
  });

  it("refuses bytes that do not match the declared type", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({
      filename: "not-really.png",
      data: Buffer.from("<html><body>404 Not Found</body></html>").toString("base64"),
      content_type: "image/png",
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(res._getJSONData().error).toBe("image_bytes_mismatch");
    expect(harness.uploads).toHaveLength(0);
  });

  it("refuses a file over the 2MB cap", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({
      filename: "huge.png",
      data: pngBytes(2 * 1024 * 1024 + 1024).toString("base64"),
      content_type: "image/png",
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(413);
    expect(res._getJSONData().error).toBe("image_too_large");
    expect(harness.uploads).toHaveLength(0);
  });

  it("accepts an SVG, which is matched on its root element rather than magic bytes", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({
      filename: "mark.svg",
      data: Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\"></svg>").toString("base64"),
      content_type: "image/svg+xml",
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(harness.uploads[0].path).toMatch(/\.svg$/);
  });

  /**
   * SLOT ROUTING. The default is the whole reason this is one route: a caller written before the
   * backdrop existed sends no `slot` and must still write the mark.
   */
  it("writes image_url and the unprefixed path when no slot is named", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({
      filename: "mark.png",
      data: pngBytes().toString("base64"),
      content_type: "image/png",
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(harness.updates[0]).toHaveProperty("image_url");
    expect(harness.updates[0]).not.toHaveProperty("backdrop_image_url");
    expect(harness.uploads[0].path.startsWith(`${ORG_ID}/`)).toBe(true);
  });

  it("writes backdrop_image_url under the backdrops/ prefix for slot=backdrop", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({
      filename: "well.jpg",
      data: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(64, 0x20)]).toString("base64"),
      content_type: "image/jpeg",
      slot: "backdrop",
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(harness.uploads[0].path).toMatch(new RegExp(`^backdrops/${ORG_ID}/\\d+-well\\.jpg$`));
    const written = harness.updates[0].backdrop_image_url as string;
    // Same bucket, so the same public host and the same storage policy answer for both slots.
    expect(written).toContain("/org-logos/backdrops/");
    expect(harness.updates[0]).not.toHaveProperty("image_url");
  });

  it("stores a pasted URL in the backdrop column when the backdrop slot is named", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({ image_url: "https://cdn.example.com/well.jpg", slot: "backdrop" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(harness.uploads).toHaveLength(0);
    expect(harness.updates[0]).toMatchObject({ backdrop_image_url: "https://cdn.example.com/well.jpg" });
    expect(harness.updates[0]).not.toHaveProperty("image_url");
  });

  /**
   * SVG is accepted for a logo and refused for a backdrop: this slot is a photograph by design,
   * and the only thing a vector adds here is a scriptable document on our own origin.
   */
  it("refuses an SVG on the backdrop slot", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({
      filename: "mark.svg",
      data: Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\"></svg>").toString("base64"),
      content_type: "image/svg+xml",
      slot: "backdrop",
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(res._getJSONData().error).toBe("unsupported_image_type");
    expect(harness.uploads).toHaveLength(0);
    expect(harness.updates).toHaveLength(0);
  });

  it("refuses a backdrop over the 6MB cap", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({
      filename: "huge.png",
      data: pngBytes(6 * 1024 * 1024 + 1024).toString("base64"),
      content_type: "image/png",
      slot: "backdrop",
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(413);
    expect(res._getJSONData().error).toBe("image_too_large");
    expect(res._getJSONData().message).toContain("6MB");
    expect(harness.uploads).toHaveLength(0);
  });

  /** The logo's own 2MB ceiling is unchanged by the bigger slot existing beside it. */
  it("keeps the logo slot at 2MB even though the backdrop allows 6MB", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({
      filename: "big.png",
      data: pngBytes(3 * 1024 * 1024).toString("base64"),
      content_type: "image/png",
      slot: "logo",
    });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(413);
    expect(res._getJSONData().message).toContain("2MB");
    expect(harness.uploads).toHaveLength(0);
  });

  /**
   * A typo'd slot is refused, never defaulted: writing `slot: "backdop"` into `image_url` would
   * quietly replace an organization's mark with a photograph.
   */
  it("refuses a slot it does not recognize instead of falling back to the logo", async () => {
    const harness = makeServiceClient();
    grantAdmin(harness.client);

    const { req, res } = post({ image_url: "https://cdn.example.com/x.png", slot: "backdop" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(res._getJSONData().error).toBe("unsupported_image_slot");
    expect(harness.updates).toHaveLength(0);
  });

  it("reports a failed row write rather than a success with no row", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const harness = makeServiceClient();
    harness.setUpdateResult({ data: null, error: { message: "row missing" } });
    grantAdmin(harness.client);

    const { req, res } = post({ image_url: "https://cdn.example.com/cht.png" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(500);
    expect(res._getJSONData().error).toBe("organization_image_write_failed");
    expect(errorSpy).toHaveBeenCalledWith("Failed to set organization image:", { message: "row missing" });
    errorSpy.mockRestore();
  });
});
