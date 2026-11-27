import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/hub/uploads/[slot]/handler";

jest.mock("@/lib/api/adminGate", () => ({ requireHubAccess: jest.fn() }));
jest.mock("formidable", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("node:fs/promises", () => ({ readFile: jest.fn(), unlink: jest.fn() }));

import { requireHubAccess } from "@/lib/api/adminGate";
import formidable from "formidable";
import { readFile, unlink } from "node:fs/promises";

const mockGate = requireHubAccess as jest.Mock;
const mockFormidable = formidable as unknown as jest.Mock;
const mockReadFile = readFile as unknown as jest.Mock;
const mockUnlink = unlink as unknown as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * The storage KEY is resolved from the DB, never taken from the caller — it is a
 * path, and a caller-supplied one writes into another page's folder. DELETE is the
 * other careful half: it removes the object at the ROW's own url, and only when
 * that url sits under `share/hub/`, so a nomination row backfilled from the legacy
 * table keeps its legacy object instead of having a path guessed for it.
 */
describe("/api/v2/admin/hub/uploads/[slot]", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  interface Rec {
    table: string;
    op: "select" | "insert" | "update" | "delete";
    eq: Array<[string, unknown]>;
    is: Array<[string, unknown]>;
    values?: Record<string, unknown>;
  }

  function makeClient(opts: { slugs?: Record<string, string | null>; existing?: unknown } = {}) {
    const calls: Rec[] = [];
    const removed: string[][] = [];
    const uploaded: Array<{ path: string; contentType?: string }> = [];

    const from = jest.fn((table: string) => {
      const rec: Rec = { table, op: "select", eq: [], is: [] };
      // `null` is a real answer here (a row with no slug), so it must not fall
      // through to the default the way `??` would.
      const slugFor = (which: "podcast" | "profile", fallback: string) =>
        opts.slugs && which in opts.slugs ? opts.slugs[which] : fallback;
      const settleOne = async () => {
        if (table === "podcasts") return { data: { slug: slugFor("podcast", "the-joe-rogan-experience") }, error: null };
        if (table === "profiles") return { data: { slug: slugFor("profile", "michael-saylor") }, error: null };
        return { data: (opts.existing as Record<string, unknown> | undefined) ?? null, error: null };
      };
      const b: Record<string, unknown> = {
        select: () => {
          if (rec.op === "select") calls.push(rec);
          return b;
        },
        insert: (values: Record<string, unknown>) => {
          rec.op = "insert";
          rec.values = values;
          calls.push(rec);
          return b;
        },
        update: (values: Record<string, unknown>) => {
          rec.op = "update";
          rec.values = values;
          calls.push(rec);
          return b;
        },
        delete: () => {
          rec.op = "delete";
          calls.push(rec);
          return b;
        },
        eq: (c: string, v: unknown) => {
          rec.eq.push([c, v]);
          return b;
        },
        is: (c: string, v: unknown) => {
          rec.is.push([c, v]);
          return b;
        },
        maybeSingle: settleOne,
        single: async () => ({ data: { id: "row-1", slot: 3 }, error: null }),
        then: (ok: (v: unknown) => unknown, err?: (e: unknown) => unknown) =>
          Promise.resolve({ data: null, error: null }).then(ok, err),
      };
      return b;
    });

    const storage = {
      from: jest.fn(() => ({
        upload: jest.fn(async (path: string, _bytes: unknown, o: { contentType?: string }) => {
          uploaded.push({ path, contentType: o?.contentType });
          return { error: null };
        }),
        remove: jest.fn(async (paths: string[]) => {
          removed.push(paths);
          return { error: null };
        }),
      })),
    };

    return { client: { from, storage }, calls, removed, uploaded };
  }

  /** formidable's callback API, with one file in the `file` field. */
  function withFile(file: { mimetype: string; filepath: string } | undefined) {
    mockFormidable.mockReturnValue({
      parse: (_req: unknown, cb: (err: unknown, fields: unknown, files: unknown) => void) =>
        cb(null, {}, file ? { file } : {}),
    });
  }

  /** A parse that throws — `code` is what tells a size cap from a broken stream. */
  function withParseError(code?: string) {
    const err = Object.assign(new Error("parse blew up"), code ? { code } : {});
    mockFormidable.mockReturnValue({
      parse: (_req: unknown, cb: (e: unknown, fields: unknown, files: unknown) => void) => cb(err, {}, {}),
    });
  }

  function run(method: "PUT" | "DELETE", query: Record<string, string>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method,
      query,
      url: "/api/v2/admin/hub/uploads/3",
    });
    return { req, res, done: handler(req, res) };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockReadFile.mockResolvedValue(Buffer.from("fake-image-bytes"));
    mockUnlink.mockResolvedValue(undefined);
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  });

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run("PUT", { slot: "3", kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("400s a podcast or speaker page: custom images are the nomination page's alone", async () => {
    for (const query of <Record<string, string>[]>[
      { slot: "3", kind: "podcast", podcast: PODCAST_ID },
      { slot: "3", kind: "speaker", profile: PROFILE_ID },
    ]) {
      for (const method of ["PUT", "DELETE"] as const) {
        const { client, calls, uploaded, removed } = makeClient();
        mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
        withFile({ mimetype: "image/png", filepath: "/tmp/x.png" });
        const { res, done } = run(method, query);
        await done;
        expect(res._getStatusCode()).toBe(400);
        expect(JSON.parse(res._getData())).toMatchObject({
          success: false,
          error: "nomination_only",
          message: "Custom images are for nomination pages only.",
        });
        expect([calls.length, uploaded.length, removed.length]).toEqual([0, 0, 0]);
      }
    }
  });

  it("400s a slot outside 1..9", async () => {
    const { client } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const { res, done } = run("PUT", { slot: "12", kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData())).toMatchObject({ success: false, error: "bad_request" });
  });

  it("404s when the ref names a row that does not exist", async () => {
    const { client } = makeClient({ slugs: { podcast: null } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    withFile({ mimetype: "image/png", filepath: "/tmp/x.png" });

    const { res, done } = run("PUT", { slot: "3", kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await done;

    expect(res._getStatusCode()).toBe(404);
    const body = JSON.parse(res._getData());
    expect(body).toMatchObject({ success: false, error: "not_found" });
    expect(typeof body.message).toBe("string");
  });

  it("415s an unsupported MIME", async () => {
    const { client, uploaded } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    withFile({ mimetype: "application/pdf", filepath: "/tmp/x.pdf" });

    const { res, done } = run("PUT", { slot: "3", kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await done;

    expect(res._getStatusCode()).toBe(415);
    expect(JSON.parse(res._getData())).toMatchObject({ success: false, error: "unsupported_type" });
    expect(uploaded).toHaveLength(0);
  });

  it("PUT uploads under share/hub and writes the row with select-then-insert", async () => {
    const { client, calls, uploaded } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    withFile({ mimetype: "image/jpeg", filepath: "/tmp/x.jpg" });

    const { res, done } = run("PUT", { slot: "3", kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await done;

    expect(uploaded[0].path).toBe("share/hub/nomination/the-joe-rogan-experience/michael-saylor/c3.jpg");
    expect(uploaded[0].contentType).toBe("image/jpeg");

    const insert = calls.find((c) => c.op === "insert");
    expect(insert?.values).toMatchObject({
      entity_type: "nomination",
      podcast_id: PODCAST_ID,
      profile_id: PROFILE_ID,
      slot: 3,
      bytes: 16,
    });
    // Never PostgREST onConflict — the unique index is on COALESCEd columns.
    expect(calls.some((c) => c.op === "update")).toBe(false);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body).toMatchObject({ success: true, message: "Slot uploaded." });
    expect(body.data.slot).toBe(3);
    expect(body.data.imageUrl).toContain("share/hub/nomination/the-joe-rogan-experience/michael-saylor/c3.jpg");
  });

  it("413s ONLY formidable's own size cap; any other parse failure is a 400", async () => {
    const { client } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    withParseError("maxFileSizeExceeded");
    const tooBig = run("PUT", { slot: "3", kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await tooBig.done;
    expect(tooBig.res._getStatusCode()).toBe(413);
    expect(JSON.parse(tooBig.res._getData())).toMatchObject({ success: false, error: "too_large" });

    // A truncated stream is not an oversize image, and telling someone to shrink a
    // file that was already fine sends them to fix the wrong thing.
    withParseError();
    const broken = run("PUT", { slot: "3", kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await broken.done;
    expect(broken.res._getStatusCode()).toBe(400);
    expect(JSON.parse(broken.res._getData())).toMatchObject({
      success: false,
      error: "bad_request",
      message: "That upload could not be read.",
    });
    spy.mockRestore();
  });

  it("always drops formidable's temp file — on success AND on failure", async () => {
    const ok = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: ok.client });
    withFile({ mimetype: "image/png", filepath: "/tmp/keep-me-not.png" });
    await run("PUT", { slot: "2", kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID }).done;
    expect(mockUnlink).toHaveBeenCalledWith("/tmp/keep-me-not.png");

    // A read that throws must still clean up, or a container accumulates 5MB files.
    mockUnlink.mockClear();
    mockReadFile.mockRejectedValueOnce(new Error("EIO"));
    const failing = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: failing.client });
    withFile({ mimetype: "image/png", filepath: "/tmp/also-gone.png" });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const res = run("PUT", { slot: "2", kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await res.done;
    expect(mockUnlink).toHaveBeenCalledWith("/tmp/also-gone.png");
    expect(res.res._getStatusCode()).toBe(500);
    spy.mockRestore();
  });

  it("DELETE removes the object only when the row's url is under share/hub/", async () => {
    const hub = makeClient({
      existing: {
        id: "row-1",
        slot: 3,
        image_url: "https://example.supabase.co/storage/v1/object/public/seo-images/share/hub/nomination/jre/saylor/c3.jpg",
      },
    });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: hub.client });
    const first = run("DELETE", { slot: "3", kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await first.done;

    expect(hub.removed).toEqual([["share/hub/nomination/jre/saylor/c3.jpg"]]);
    expect(hub.calls.some((c) => c.op === "delete")).toBe(true);
    expect(JSON.parse(first.res._getData())).toMatchObject({
      success: true,
      message: "Slot cleared.",
      data: { deleted: true },
    });

    // A row backfilled from the legacy table keeps its legacy object: the row is
    // dropped, the file is left alone rather than guessed at.
    const legacy = makeClient({
      existing: {
        id: "row-2",
        slot: 3,
        image_url: "https://example.supabase.co/storage/v1/object/public/seo-images/share/guest/jre/saylor/c3.jpg",
      },
    });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: legacy.client });
    const second = run("DELETE", { slot: "3", kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await second.done;

    expect(legacy.removed).toEqual([]);
    expect(legacy.calls.some((c) => c.op === "delete")).toBe(true);
    expect(second.res._getStatusCode()).toBe(200);
  });
});
