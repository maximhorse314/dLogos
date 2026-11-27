import { Readable } from "stream";
import { createResponse } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/blog/upload";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
}));

import { createBackendServiceRoleClient } from "@/services/backendAuthService";

const mockClient = createBackendServiceRoleClient as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route: anything under pages/
 * with a page extension becomes a ROUTE, and a test file there ships as one
 * (it broke develop's Vercel build once already, fixed in 1b519e89a).
 *
 * Contract test for POST /api/v2/blog/upload. The endpoint is the media host
 * for campaign assets authored outside the app (Airtable takes a URL, not a
 * binary), so what it will and will not accept is the whole contract. It has
 * three entry shapes — JSON+base64, raw binary, and presign — and all have to
 * hold.
 */
describe("POST /api/v2/blog/upload", () => {
  const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
  /** The JSON path reads a base64 body, so its ceiling is 4/3 of the file cap. */
  const MAX_JSON_BODY_BYTES = Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 64 * 1024;

  /** Records what actually reached storage, so tests assert on the call, not just output. */
  function makeClient(uploadError: { message: string } | null = null) {
    const upload = jest.fn(async (..._args: unknown[]) => ({
      data: { path: "p" },
      error: uploadError,
    }));
    const getPublicUrl = jest.fn((_path: string) => ({
      data: { publicUrl: "https://storage.example.com/blog/1/clip.mp4" },
    }));
    const createSignedUploadUrl = jest.fn(
      async (
        _path: string,
        _options?: { upsert?: boolean }
      ): Promise<{
        data: { signedUrl: string; path: string; token: string } | null;
        error: { message: string } | null;
      }> => ({
        data: {
          signedUrl: "https://storage.example.com/object/upload/sign/blog/1/clip.mp4?token=tok",
          path: "blog/1/clip.mp4",
          token: "tok",
        },
        error: null,
      })
    );
    const from = jest.fn(() => ({ upload, getPublicUrl, createSignedUploadUrl }));
    mockClient.mockReturnValue({ storage: { from } });
    return { from, upload, getPublicUrl, createSignedUploadUrl };
  }

  /**
   * The route reads the request stream itself (bodyParser is off), so the double
   * has to be a real Readable — node-mocks-http's request object is not one.
   */
  function makeReq(
    source: Buffer | AsyncIterable<Buffer> | Iterable<Buffer>,
    headers: Record<string, string>,
    query: Record<string, string> = {}
  ) {
    const stream = Readable.from(Buffer.isBuffer(source) ? [source] : source) as unknown as {
      method: string;
      headers: Record<string, string>;
      query: Record<string, string>;
    };
    stream.method = "POST";
    stream.headers = headers;
    stream.query = query;
    return stream as unknown as NextApiRequest;
  }

  function jsonReq(body: Record<string, unknown>) {
    return makeReq(Buffer.from(JSON.stringify(body)), { "content-type": "application/json" });
  }

  function res() {
    return createResponse<NextApiResponse>();
  }

  const bytes = Buffer.from("not really a video, but bytes are bytes");
  const tinyBase64 = bytes.toString("base64");

  beforeEach(() => {
    jest.clearAllMocks();
    // Keep the deliberate server-side error log out of the test output.
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    (console.error as jest.Mock).mockRestore?.();
  });

  describe("JSON + base64 (the original shape)", () => {
    it("accepts video and hands the declared content type to storage", async () => {
      const { from, upload } = makeClient();
      const r = res();

      await handler(
        jsonReq({ filename: "clip.mp4", data: tinyBase64, content_type: "video/mp4" }),
        r
      );

      expect(r._getStatusCode()).toBe(201);
      const body = JSON.parse(r._getData());
      expect(body.success).toBe(true);
      expect(body.data.url).toBe("https://storage.example.com/blog/1/clip.mp4");
      expect(from).toHaveBeenCalledWith("blog-images");
      // The stored object must keep its real type, or the CDN serves it as a download.
      expect(upload.mock.calls[0][2]).toMatchObject({ contentType: "video/mp4" });
      // And the bytes must survive the base64 round trip intact.
      expect(Buffer.compare(upload.mock.calls[0][1] as Buffer, bytes)).toBe(0);
    });

    it.each(["video/quicktime", "video/webm", "image/png", "image/gif"])(
      "accepts %s",
      async (content_type) => {
        makeClient();
        const r = res();
        await handler(jsonReq({ filename: "asset", data: tinyBase64, content_type }), r);
        expect(r._getStatusCode()).toBe(201);
      }
    );

    it.each(["application/pdf", "text/html", "application/octet-stream"])(
      "rejects %s",
      async (content_type) => {
        const { upload } = makeClient();
        const r = res();
        await handler(jsonReq({ filename: "payload", data: tinyBase64, content_type }), r);
        expect(r._getStatusCode()).toBe(400);
        expect(upload).not.toHaveBeenCalled();
      }
    );

    it("rejects an empty file rather than storing a zero-byte object", async () => {
      const { upload } = makeClient();
      const r = res();
      await handler(jsonReq({ filename: "clip.mp4", data: "====", content_type: "video/mp4" }), r);
      expect(r._getStatusCode()).toBe(400);
      expect(upload).not.toHaveBeenCalled();
    });

    it("rejects a malformed JSON body without a 500", async () => {
      const { upload } = makeClient();
      const r = res();
      await handler(makeReq(Buffer.from("{nope"), { "content-type": "application/json" }), r);
      expect(r._getStatusCode()).toBe(400);
      expect(JSON.parse(r._getData()).error).toBe("invalid_json");
      expect(upload).not.toHaveBeenCalled();
    });

    it("refuses an oversized base64 body before parsing it", async () => {
      const { upload } = makeClient();
      const r = res();
      await handler(makeReq(oversizedStream(MAX_JSON_BODY_BYTES), { "content-type": "application/json" }), r);
      expect(r._getStatusCode()).toBe(413);
      expect(upload).not.toHaveBeenCalled();
      expect(JSON.parse(r._getData()).message).toMatch(/50MB/);
    });
  });

  describe("raw binary", () => {
    it("accepts the body as the file, typed and named from the request", async () => {
      const { upload } = makeClient();
      const r = res();

      await handler(
        makeReq(bytes, { "content-type": "video/mp4", "x-upload-filename": "clip.mp4" }),
        r
      );

      expect(r._getStatusCode()).toBe(201);
      expect(upload.mock.calls[0][0]).toMatch(/clip\.mp4$/);
      expect(upload.mock.calls[0][2]).toMatchObject({ contentType: "video/mp4" });
      // Raw means raw: the bytes must reach storage untouched.
      expect(Buffer.compare(upload.mock.calls[0][1] as Buffer, bytes)).toBe(0);
    });

    it("takes the filename from ?filename= as well", async () => {
      const { upload } = makeClient();
      const r = res();

      await handler(makeReq(bytes, { "content-type": "video/webm" }, { filename: "b.webm" }), r);

      expect(r._getStatusCode()).toBe(201);
      expect(upload.mock.calls[0][0]).toMatch(/b\.webm$/);
    });

    it("tolerates a charset on the content type", async () => {
      makeClient();
      const r = res();
      await handler(
        makeReq(bytes, { "content-type": "video/mp4; charset=binary", "x-upload-filename": "c.mp4" }),
        r
      );
      expect(r._getStatusCode()).toBe(201);
    });

    it("refuses an upload with no filename instead of inventing one", async () => {
      const { upload } = makeClient();
      const r = res();
      await handler(makeReq(bytes, { "content-type": "video/mp4" }), r);
      expect(r._getStatusCode()).toBe(400);
      expect(JSON.parse(r._getData()).error).toBe("missing_filename");
      expect(upload).not.toHaveBeenCalled();
    });

    it.each(["application/pdf", "application/octet-stream", ""])(
      "refuses content type %p",
      async (contentType) => {
        const { upload } = makeClient();
        const r = res();
        await handler(
          makeReq(bytes, { "content-type": contentType, "x-upload-filename": "x" }),
          r
        );
        expect(r._getStatusCode()).toBe(400);
        expect(upload).not.toHaveBeenCalled();
      }
    );

    it("stops reading once the stream passes the cap, before storage", async () => {
      const { upload } = makeClient();
      const r = res();

      await handler(
        makeReq(oversizedStream(MAX_UPLOAD_BYTES), { "content-type": "video/mp4", "x-upload-filename": "big.mp4" }),
        r
      );

      expect(r._getStatusCode()).toBe(413);
      expect(upload).not.toHaveBeenCalled();
      expect(JSON.parse(r._getData()).message).toMatch(/50MB/);
    });
  });

  describe("presign (signed upload URL)", () => {
    it("mints a signed upload URL and public URL without buffering the file", async () => {
      const { upload, getPublicUrl, createSignedUploadUrl } = makeClient();
      const r = res();

      await handler(
        jsonReq({ filename: "clip.mp4", content_type: "video/mp4", presign: true }),
        r
      );

      expect(r._getStatusCode()).toBe(200);
      const body = JSON.parse(r._getData());
      expect(body.success).toBe(true);
      expect(body.data.uploadUrl).toBe(
        "https://storage.example.com/object/upload/sign/blog/1/clip.mp4?token=tok"
      );
      expect(body.data.publicUrl).toBe("https://storage.example.com/blog/1/clip.mp4");
      // Presign must not push bytes through the handler's storage path.
      expect(upload).not.toHaveBeenCalled();
      // The signed path and the public URL are derived from the same storage path.
      expect(createSignedUploadUrl).toHaveBeenCalledTimes(1);
      expect(getPublicUrl).toHaveBeenCalledTimes(1);
      expect(createSignedUploadUrl.mock.calls[0][0]).toBe(getPublicUrl.mock.calls[0][0]);
      expect(createSignedUploadUrl.mock.calls[0][0]).toMatch(/blog\/\d+\/clip\.mp4$/);
    });

    it.each(["application/pdf", "text/html", "application/octet-stream"])(
      "rejects non-media content type %s",
      async (content_type) => {
        const { createSignedUploadUrl } = makeClient();
        const r = res();
        await handler(jsonReq({ filename: "payload", content_type, presign: true }), r);
        expect(r._getStatusCode()).toBe(400);
        expect(createSignedUploadUrl).not.toHaveBeenCalled();
      }
    );

    it("rejects a presign request without a filename", async () => {
      const { createSignedUploadUrl } = makeClient();
      const r = res();
      await handler(jsonReq({ content_type: "video/mp4", presign: true }), r);
      expect(r._getStatusCode()).toBe(400);
      expect(createSignedUploadUrl).not.toHaveBeenCalled();
    });

    it("surfaces a signing failure as a 500, not a server fault", async () => {
      const { createSignedUploadUrl } = makeClient();
      createSignedUploadUrl.mockResolvedValueOnce({
        data: null,
        error: { message: "Storage unreachable" },
      });
      const r = res();
      await handler(jsonReq({ filename: "clip.mp4", content_type: "video/mp4", presign: true }), r);
      expect(r._getStatusCode()).toBe(500);
      expect(JSON.parse(r._getData()).error).toBe("presign_failed");
    });
  });

  describe("failure reporting", () => {
    it("never returns the raw storage error to the caller", async () => {
      makeClient({ message: "postgres://user:pw@db.internal:5432 permission denied for bucket" });
      const r = res();

      await handler(
        jsonReq({ filename: "clip.mp4", data: tinyBase64, content_type: "video/mp4" }),
        r
      );

      expect(r._getStatusCode()).toBe(500);
      const serialized = r._getData();
      expect(serialized).not.toMatch(/db\.internal|postgres:\/\//);
      const body = JSON.parse(serialized);
      expect(body.success).toBe(false);
      expect(body.error).toBe("storage_upload_failed");
      expect(body.message).toBeTruthy();
    });

    it("reports a storage size rejection as 413, not a server fault", async () => {
      makeClient({ message: "The object exceeded the maximum allowed size" });
      const r = res();

      await handler(
        jsonReq({ filename: "clip.mp4", data: tinyBase64, content_type: "video/mp4" }),
        r
      );

      expect(r._getStatusCode()).toBe(413);
      expect(JSON.parse(r._getData()).error).toBe("storage_file_too_large");
    });

    it("rejects any method other than POST", async () => {
      const r = res();
      const req = makeReq(Buffer.alloc(0), {});
      (req as unknown as { method: string }).method = "GET";

      await handler(req, r);

      expect(r._getStatusCode()).toBe(405);
    });
  });

  /**
   * Yields past a cap by re-emitting ONE megabyte, so the boundary is exercised
   * without ever allocating the full size: the route bails on the running total,
   * and every chunk it holds is the same buffer.
   */
  function* oversizedStream(limit: number) {
    const chunk = Buffer.alloc(1024 * 1024);
    for (let sent = 0; sent <= limit + chunk.length * 8; sent += chunk.length) {
      yield chunk;
    }
  }
});
