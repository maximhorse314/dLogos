import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/hub/cards/handler";

jest.mock("@/lib/api/adminGate", () => ({ requireHubAccess: jest.fn() }));
import { requireHubAccess } from "@/lib/api/adminGate";
const mockGate = requireHubAccess as jest.Mock;

// The pledge position has its own suite (lib/api/hub/__tests__/pledgeParts.test.ts).
jest.mock("@/lib/api/hub/pledgeParts", () => ({ loadHubPledgeParts: jest.fn() }));
import { loadHubPledgeParts } from "@/lib/api/hub/pledgeParts";
const mockPledge = loadHubPledgeParts as jest.Mock;
const PLEDGE_PARTS = {
  pledge: { totalAmountCents: 500, backerCount: 1, backers: [], privateBackerCount: 0, beneficiary: null },
  pledgeBacker: { amountLabel: "$5", backerName: "Ankit B." },
  pledgeCard: { amountCents: 500, backer: { name: "Ankit B.", imageUrl: null }, beneficiary: null },
};

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * All NINE slots come back whether or not anything was uploaded (an absent
 * slot would read as "this page has fewer slots"). The retired HTML templates
 * (`share_card_templates`) are no longer part of the gallery at all.
 */
describe("GET /api/v2/admin/hub/cards", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  interface Rec {
    table: string;
    select: string;
    eq: Array<[string, unknown]>;
    is: Array<[string, unknown]>;
  }

  function makeClient(opts: {
    uploads?: unknown[];
    pageConfig?: Record<string, unknown> | null;
    customTitle?: string | null;
    uploadsError?: { message: string };
    overridesError?: { message: string };
  } = {}) {
    const calls: Rec[] = [];
    const from = jest.fn((table: string) => {
      const rec: Rec = { table, select: "", eq: [], is: [] };
      calls.push(rec);
      const settle = () => {
        if (table === "custom_share_templates") {
          return { data: opts.uploads ?? [], error: opts.uploadsError ?? null };
        }
        return { data: [], error: null };
      };
      const b: Record<string, unknown> = {
        select: (cols: string) => {
          rec.select = cols;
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
        order: () => Promise.resolve(settle()),
        maybeSingle: async () => {
          // The custom-title read selects the one column; the overrides read
          // selects page_config. Answer whichever this builder asked for.
          if (rec.select.includes("custom_title")) {
            return { data: opts.customTitle === undefined ? null : { custom_title: opts.customTitle }, error: null };
          }
          return {
            data: opts.overridesError ? null : opts.pageConfig === undefined ? null : { page_config: opts.pageConfig },
            error: opts.overridesError ?? null,
          };
        },
        then: (ok: (v: unknown) => unknown, err?: (e: unknown) => unknown) =>
          Promise.resolve(settle()).then(ok, err),
      };
      return b;
    });
    return { client: { from }, calls };
  }

  function run(query: Record<string, string>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query,
      url: "/api/v2/admin/hub/cards",
    });
    return { req, res, done: handler(req, res) };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockPledge.mockResolvedValue(PLEDGE_PARTS);
  });

  it("carries a nomination's pledge position, and none for a podcast", async () => {
    const nomination = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: nomination.client });
    const first = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await first.done;
    expect(JSON.parse(first.res._getData()).data.pledge).toEqual(PLEDGE_PARTS);
    expect(mockPledge).toHaveBeenCalledWith(nomination.client, PODCAST_ID, PROFILE_ID);

    const podcast = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: podcast.client });
    mockPledge.mockClear();
    const second = run({ kind: "podcast", podcast: PODCAST_ID });
    await second.done;
    expect(JSON.parse(second.res._getData()).data.pledge).toBeNull();
    expect(mockPledge).not.toHaveBeenCalled();
  });

  it("500s a failed pledge read rather than drawing an empty position over real pledges", async () => {
    const { client } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    mockPledge.mockRejectedValue({ message: "permission denied for function get_public_podcast_pledge_stats" });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { res, done } = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await done;
    expect(res._getStatusCode()).toBe(500);
    expect(JSON.parse(res._getData())).toMatchObject({ success: false, error: "read_failed" });
    expect(res._getData()).not.toContain("permission denied");
    spy.mockRestore();
  });

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("400s a ref that does not match the kind", async () => {
    const { client } = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "nomination", profile: PROFILE_ID });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData())).toMatchObject({ success: false, error: "bad_request" });
  });

  it("returns all nine slots, filling the empty ones", async () => {
    const { client } = makeClient({
      uploads: [
        { slot: 2, image_url: "https://x/c2.jpg", carousel_position: 1 },
        { slot: 7, image_url: "https://x/c7.jpg", carousel_position: null },
      ],
    });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;

    const uploads = JSON.parse(res._getData()).data.uploads as Array<{
      slot: number;
      imageUrl: string | null;
      carouselPosition: number | null;
    }>;
    expect(uploads).toHaveLength(9);
    expect(uploads.map((u) => u.slot)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(uploads[1]).toEqual({ slot: 2, imageUrl: "https://x/c2.jpg", carouselPosition: 1 });
    expect(uploads[0]).toEqual({ slot: 1, imageUrl: null, carouselPosition: null });
    expect(uploads[6]).toEqual({ slot: 7, imageUrl: "https://x/c7.jpg", carouselPosition: null });
  });

  it("never reads the retired HTML templates, on any page kind", async () => {
    const nomination = makeClient();
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: nomination.client });
    const first = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await first.done;
    expect(JSON.parse(first.res._getData()).data).not.toHaveProperty("campaign");
    expect(nomination.calls.some((c) => c.table === "share_card_templates")).toBe(false);
  });

  it("returns persisted overrides, and {} when none are set", async () => {
    const withOverrides = makeClient({
      pageConfig: { share_overrides: { speakerImageUrl: "https://x/face.jpg" }, layout: "ignored" },
    });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: withOverrides.client });
    const first = run({ kind: "podcast", podcast: PODCAST_ID });
    await first.done;
    expect(JSON.parse(first.res._getData()).data.overrides).toEqual({ speakerImageUrl: "https://x/face.jpg" });

    const without = makeClient({ pageConfig: null });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: without.client });
    const second = run({ kind: "podcast", podcast: PODCAST_ID });
    await second.done;
    expect(JSON.parse(second.res._getData()).data.overrides).toEqual({});
  });

  it("carries the nomination's custom title, trimmed, and null when absent or blank", async () => {
    const withTitle = makeClient({ customTitle: "  The Bitcoin conversation  " });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: withTitle.client });
    const first = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await first.done;
    expect(JSON.parse(first.res._getData()).data.customTitle).toBe("The Bitcoin conversation");

    for (const blank of [null, "   "]) {
      const bare = makeClient({ customTitle: blank });
      mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: bare.client });
      const second = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
      await second.done;
      // Null, never "": a blank stored title is no title.
      expect(JSON.parse(second.res._getData()).data.customTitle).toBeNull();
    }
  });

  it("a podcast or speaker page carries customTitle: null and never reads the metadata table for it", async () => {
    const { client, calls } = makeClient({ customTitle: "should never be read" });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    expect(JSON.parse(res._getData()).data.customTitle).toBeNull();
    expect(calls.some((c) => c.select.includes("custom_title"))).toBe(false);
  });

  it("500s a failed OVERRIDES read — never success with an empty override block", async () => {
    // The dangerous answer is `{}`: the hub would render an empty override form
    // over a real stored block, and the next save would write that emptiness back.
    const { client } = makeClient({ overridesError: { message: "column \"page_config\" does not exist" } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body).toMatchObject({ success: false, error: "read_failed" });
    expect(body.success).not.toBe(true);
    expect(res._getData()).not.toContain("does not exist");
    spy.mockRestore();
  });

  it("500s a failed uploads read with a user-facing message", async () => {
    const { client } = makeClient({ uploadsError: { message: "relation \"custom_share_templates\" does not exist" } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;

    expect(res._getStatusCode()).toBe(500);
    expect(JSON.parse(res._getData())).toMatchObject({ success: false, error: "read_failed" });
    expect(res._getData()).not.toContain("does not exist");
    spy.mockRestore();
  });
});
