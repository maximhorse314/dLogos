import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/pages-router/api/v2/admin/hub/card-upload";

jest.mock("@/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
jest.mock("formidable", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("node:fs/promises", () => ({ readFile: jest.fn(), unlink: jest.fn() }));

import { requireAdmin } from "@/lib/api/adminGate";
import formidable from "formidable";
import { readFile, unlink } from "node:fs/promises";

const mockGate = requireAdmin as jest.Mock;
const mockFormidable = formidable as unknown as jest.Mock;
const mockReadFile = readFile as unknown as jest.Mock;
const mockUnlink = unlink as unknown as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * The composer renders its card in the BROWSER, so what it holds is a blob URL,
 * which is meaningless to the poster and to X. This route is the one step that
 * turns those bytes into something a post can carry: an object under
 * `share/hub/composer/`, addressed by a fresh id rather than by the page, because
 * the card belongs to one post and must not overwrite the last one.
 */
describe("/api/v2/admin/hub/card-upload", () => {
  function makeClient(opts: { uploadError?: { message: string } } = {}) {
    const uploaded: Array<{ path: string; contentType?: string; upsert?: boolean }> = [];
    const storage = {
      from: jest.fn(() => ({
        upload: jest.fn(async (path: string, _bytes: unknown, o: { contentType?: string; upsert?: boolean }) => {
          uploaded.push({ path, contentType: o?.contentType, upsert: o?.upsert });
          return { error: opts.uploadError ?? null };
        }),
      })),
    };
    return { client: { storage }, uploaded, storage };
  }

  function withFile(file: { mimetype: string; filepath: string } | undefined) {
    mockFormidable.mockReturnValue({
      parse: (_req: unknown, cb: (err: unknown, fields: unknown, files: unknown) => void) => cb(null, {}, file ? { file } : {}),
    });
  }

  function withParseError(code?: string) {
    const err = Object.assign(new Error("parse blew up"), code ? { code } : {});
    mockFormidable.mockReturnValue({
      parse: (_req: unknown, cb: (e: unknown, f: unknown, files: unknown) => void) => cb(err, {}, {}),
    });
  }

  function run(method: "POST" | "GET" = "POST") {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method, url: "/api/v2/admin/hub/card-upload" });
    return { req, res, done: handler(req, res) };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockReadFile.mockResolvedValue(Buffer.from("fake-card-bytes"));
    mockUnlink.mockResolvedValue(undefined);
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  });

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    withFile({ mimetype: "image/jpeg", filepath: "/tmp/card.jpg" });
    const { res, done } = run();
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("stores the card under share/hub/composer and answers with its public URL", async () => {
    const { client, uploaded } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    withFile({ mimetype: "image/jpeg", filepath: "/tmp/card.jpg" });

    const { res, done } = run();
    await done;

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.url).toMatch(
      /^https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/seo-images\/share\/hub\/composer\/[0-9a-f-]{36}\.jpg$/,
    );
    expect(uploaded).toHaveLength(1);
    expect(uploaded[0].contentType).toBe("image/jpeg");
    // The temp file formidable wrote is always dropped.
    expect(mockUnlink).toHaveBeenCalledWith("/tmp/card.jpg");
  });

  /**
   * A fresh id per call. Overwriting one path would rewrite the card on a post
   * that already went out, which is the one thing an archive must not do.
   */
  it("never reuses a path between two uploads", async () => {
    const { client, uploaded } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    withFile({ mimetype: "image/jpeg", filepath: "/tmp/card.jpg" });
    await run().done;
    await run().done;
    expect(uploaded[0].path).not.toBe(uploaded[1].path);
  });

  it("names the object after the bytes it holds, not always .jpg", async () => {
    const { client, uploaded } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    withFile({ mimetype: "image/png", filepath: "/tmp/card.png" });
    await run().done;
    expect(uploaded[0].path).toMatch(/\.png$/);
  });

  it("415s a file type the card renderer never produces", async () => {
    const { client, uploaded } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    withFile({ mimetype: "application/pdf", filepath: "/tmp/card.pdf" });
    const { res, done } = run();
    await done;
    expect(res._getStatusCode()).toBe(415);
    expect(uploaded).toHaveLength(0);
  });

  it("400s when no file was attached", async () => {
    const { client } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    withFile(undefined);
    const { res, done } = run();
    await done;
    expect(res._getStatusCode()).toBe(400);
  });

  /** Only formidable's own size guard is a 413; a broken stream is a bad request. */
  it("tells a size cap from a broken upload", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    withParseError("maxFileSizeExceeded");
    const big = run();
    await big.done;
    expect(big.res._getStatusCode()).toBe(413);

    withParseError();
    const broken = run();
    await broken.done;
    expect(broken.res._getStatusCode()).toBe(400);
    expect(errorSpy).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalledWith("[admin/hub/card-upload] parse failed:", expect.any(Error));
    errorSpy.mockRestore();
  });

  it("reports a storage failure rather than answering with a URL nothing is behind", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeClient({ uploadError: { message: "bucket exploded" } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    withFile({ mimetype: "image/jpeg", filepath: "/tmp/card.jpg" });
    const { res, done } = run();
    await done;
    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(false);
    // The driver's own text never crosses the network (CLAUDE.md).
    expect(JSON.stringify(body)).not.toMatch(/bucket exploded/);
    expect(errorSpy).toHaveBeenCalledWith("[admin/hub/card-upload] storage upload failed:", { message: "bucket exploded" });
    errorSpy.mockRestore();
  });
});
