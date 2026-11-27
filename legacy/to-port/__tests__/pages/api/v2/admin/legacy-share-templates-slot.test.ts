import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/podcasts/[id]/guests/[xHandle]/share-templates/[slot]";

jest.mock("@/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));

import { requireAdmin } from "@/lib/api/adminGate";

const mockGate = requireAdmin as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * The LEGACY admin dialog's slot route, repointed at `custom_share_templates`
 * (phase 4 deletes the dialog; until then both write paths must land on ONE row,
 * or an image uploaded in the hub is invisible on the live page).
 *
 * DELETE removes the object at the ROW's own stored url, and only when it sits
 * under `share/guest/` — the legacy namespace this route mints. Guessing a path
 * from the ref would miss a hub-uploaded object entirely.
 */
describe("DELETE /api/v2/admin/podcasts/[id]/guests/[xHandle]/share-templates/[slot]", () => {
  const PODCAST_ID = "20000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "10000000-0000-4000-8000-000000000009";
  const LEGACY_URL =
    "https://proj.supabase.co/storage/v1/object/public/seo-images/share/guest/jre/saylor/c3.jpg";

  interface Rec {
    table: string;
    op: "select" | "delete" | "update" | "insert";
    eq: Array<[string, unknown]>;
    is: Array<[string, unknown]>;
  }

  function makeGate(opts: { profile?: { id: string } | null; row?: unknown } = {}) {
    const calls: Rec[] = [];
    const removed: string[][] = [];

    const from = jest.fn((table: string) => {
      const rec: Rec = { table, op: "select", eq: [], is: [] };
      calls.push(rec);
      const settle = async () => {
        if (table === "podcasts") return { data: { slug: "jre" }, error: null };
        if (table === "profiles")
          return {
            data: opts.profile === undefined ? { id: PROFILE_ID } : opts.profile,
            error: null,
          };
        return { data: opts.row ?? null, error: null };
      };
      const b: Record<string, unknown> = {
        select: () => b,
        delete: () => {
          rec.op = "delete";
          return b;
        },
        update: () => {
          rec.op = "update";
          return b;
        },
        eq: (column: string, value: unknown) => {
          rec.eq.push([column, value]);
          return b;
        },
        is: (column: string, value: unknown) => {
          rec.is.push([column, value]);
          return b;
        },
        maybeSingle: settle,
        single: settle,
        then: (ok: (v: unknown) => unknown, err?: (e: unknown) => unknown) =>
          Promise.resolve({ data: null, error: null }).then(ok, err),
      };
      return b;
    });

    const serviceClient = {
      from,
      storage: {
        from: jest.fn(() => ({
          remove: jest.fn(async (paths: string[]) => {
            removed.push(paths);
            return { data: null, error: null };
          }),
        })),
      },
    };
    return { gate: { serviceClient }, calls, removed };
  }

  function run(query: Record<string, string>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "DELETE", query });
    return { res, done: handler(req, res) };
  }

  beforeEach(() => jest.clearAllMocks());

  it("deletes the nomination row from custom_share_templates, keyed by profile id and slot", async () => {
    const { gate, calls } = makeGate({ row: { id: "row-1", image_url: LEGACY_URL } });
    mockGate.mockResolvedValue(gate);

    const { res, done } = run({ id: PODCAST_ID, xHandle: "Saylor", slot: "3" });
    await done;

    expect(res._getStatusCode()).toBe(200);

    // A bare segment is tried as a SLUG first (the canonical identity every
    // profile has, d10); the @lowercase-canonicalised handle pass (a14) runs
    // only when that misses. This mock answers every column, so the slug pass
    // settles it. Ordering matters here beyond tidiness: keyed handle-first, an
    // admin DELETE addressed by slug would have removed a row belonging to
    // whichever junk profile happened to carry that slug as its handle.
    expect(calls.find((c) => c.table === "profiles")?.eq).toEqual([["slug", "saylor"]]);

    const del = calls.find((c) => c.op === "delete");
    expect(del?.table).toBe("custom_share_templates");
    expect(del?.eq).toEqual(
      expect.arrayContaining([
        ["entity_type", "nomination"],
        ["podcast_id", PODCAST_ID],
        ["profile_id", PROFILE_ID],
        ["slot", 3],
      ])
    );
    expect(del?.eq.some(([column]) => column === "x_handle")).toBe(false);
    expect(calls.some((c) => c.table === "nomination_custom_share_templates")).toBe(false);
  });

  it("removes the storage object named by the row's own image_url", async () => {
    const { gate, removed } = makeGate({ row: { id: "row-1", image_url: LEGACY_URL } });
    mockGate.mockResolvedValue(gate);

    const { done } = run({ id: PODCAST_ID, xHandle: "saylor", slot: "3" });
    await done;

    expect(removed).toEqual([["share/guest/jre/saylor/c3.jpg"]]);
  });

  it("leaves a hub-uploaded object alone — this route only owns share/guest/", async () => {
    const { gate, removed, calls } = makeGate({
      row: {
        id: "row-1",
        image_url:
          "https://proj.supabase.co/storage/v1/object/public/seo-images/share/hub/nomination/jre/saylor/c3.jpg",
      },
    });
    mockGate.mockResolvedValue(gate);

    const { done } = run({ id: PODCAST_ID, xHandle: "saylor", slot: "3" });
    await done;

    expect(removed).toEqual([]);
    // The ROW still goes: clearing the slot is what the admin asked for.
    expect(calls.some((c) => c.op === "delete")).toBe(true);
  });

  it("404s on an unknown nominee instead of deleting nothing and reporting success", async () => {
    const { gate, calls } = makeGate({ profile: null });
    mockGate.mockResolvedValue(gate);

    const { res, done } = run({ id: PODCAST_ID, xHandle: "nobody", slot: "3" });
    await done;

    expect(res._getStatusCode()).toBe(404);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(false);
    expect(body.error).toBe("nominee_not_found");
    expect(calls.some((c) => c.op === "delete")).toBe(false);
  });
});
