import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/hub/seeding";
import { SEEDING_SECTIONS } from "@/components/admin/seedingTracker/sections";

jest.mock("@/lib/api/adminGate", () => ({ requireHubAccess: jest.fn() }));
import { requireHubAccess } from "@/lib/api/adminGate";
const mockGate = requireHubAccess as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * The section LIST comes from SEEDING_SECTIONS, not from the rpc, so a section the
 * rpc has no row for reads "not seeded" rather than vanishing off the checklist —
 * a missing row and a false flag look identical to a reader, and only one of them
 * is a bug worth hiding.
 */
describe("GET /api/v2/admin/hub/seeding", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  function makeClient(result: { data?: unknown; error?: { message: string } | null }) {
    const rpc = jest.fn(async () => ({ data: result.data ?? null, error: result.error ?? null }));
    return { client: { rpc }, rpc };
  }

  function run(query: Record<string, string>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query,
      url: "/api/v2/admin/hub/seeding",
    });
    return { req, res, done: handler(req, res) };
  }

  beforeEach(() => jest.clearAllMocks());

  it("writes nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("400s a ref that does not match the kind", async () => {
    const { client } = makeClient({ data: [] });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "speaker", podcast: PODCAST_ID });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData())).toMatchObject({ success: false, error: "bad_request" });
  });

  it("calls the rpc with the kind's refs and labels every section from SEEDING_SECTIONS", async () => {
    const { client, rpc } = makeClient({
      data: [
        { section_id: "bio", seeded: true, last_seeded_at: "2026-08-01T00:00:00.000Z" },
        { section_id: "socials", seeded: true, last_seeded_at: "2026-08-09T00:00:00.000Z" },
        { section_id: "categories", seeded: false, last_seeded_at: null },
        { section_id: "embedded_media", seeded: false, last_seeded_at: null },
      ],
    });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;

    expect(rpc).toHaveBeenCalledWith("get_admin_seeding_status", {
      p_kind: "speaker",
      p_podcast_id: null,
      p_profile_id: PROFILE_ID,
    });
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.sections).toEqual(
      SEEDING_SECTIONS.speaker.map((s) => ({
        id: s.key,
        label: s.label,
        seeded: s.key === "bio" || s.key === "socials",
      }))
    );
    // The newest timestamp across the seeded sections, not the first one seen.
    expect(body.data.lastSeededAt).toBe("2026-08-09T00:00:00.000Z");
  });

  it("a section with no rpc row is seeded: false, and still appears", async () => {
    const { client } = makeClient({ data: [{ section_id: "bio", seeded: true, last_seeded_at: null }] });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;

    const sections = JSON.parse(res._getData()).data.sections as Array<{ id: string; seeded: boolean }>;
    expect(sections).toHaveLength(SEEDING_SECTIONS.speaker.length);
    expect(sections.find((s) => s.id === "embedded_media")).toEqual({
      id: "embedded_media",
      label: "Embedded Media",
      seeded: false,
    });
    // Nothing carries a timestamp, so the page has never been seeded.
    expect(JSON.parse(res._getData()).data.lastSeededAt).toBeNull();
  });

  it("500s with a user-facing message when the rpc errors", async () => {
    const { client } = makeClient({ error: { message: "function does not exist" } });
    mockGate.mockResolvedValue({ adminEmail: "ankit@dlogos.xyz", serviceClient: client });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    const { res, done } = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
    await done;

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body).toMatchObject({ success: false, error: "read_failed" });
    expect(typeof body.message).toBe("string");
    expect(res._getData()).not.toContain("function does not exist");
    spy.mockRestore();
  });
});
