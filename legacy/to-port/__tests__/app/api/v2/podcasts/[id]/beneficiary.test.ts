/** @jest-environment node */
import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/beneficiary/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (error: string, message?: string) => ({ success: false, error, message, data: null }),
}));

// Only the RESOLVER is faked. `toPublicBeneficiary` is a pure mapping and stays real:
// it is what shapes the body these tests assert against, and it is now shared with the
// nomination page's getServerSideProps, so a stub here would test neither caller.
//
// The route reads the whole SET (`resolveBeneficiaries`). These tests script one
// beneficiary through `resolveBeneficiary` and the set is that one, so every existing
// assertion still describes a one-beneficiary nomination; the several-beneficiary case
// is scripted directly on `resolveBeneficiaries` below.
jest.mock("@/lib/pledging/beneficiary", () => {
  const single = jest.fn();
  return {
    ...jest.requireActual("@/lib/pledging/beneficiary"),
    resolveBeneficiary: single,
    resolveBeneficiaries: jest.fn((...args: unknown[]) =>
      Promise.resolve(single(...args)).then((b: unknown) => [b])
    ),
  };
});

import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { resolveBeneficiaries, resolveBeneficiary } from "@/lib/pledging/beneficiary";
import { pledgeRequestErrors } from "@/lib/pledging/errors";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const ORG_ID = "00000000-0000-4000-8000-000000000101";
const NOMINEE_ID = "00000000-0000-4000-8000-000000000201";
// A real uuid: the route now refuses a malformed id up front rather than letting Postgres
// answer 22P02 and reporting that as a server failure.
const PODCAST_ID = "00000000-0000-4000-8000-000000000301";

const RESOLVED = {
  assignment_id: "00000000-0000-4000-8000-0000000002a1",
  set_by_role: "admin" as const,
  is_podcast_default: false,
  organization: {
    id: ORG_ID,
    // Deliberately different from the snapshot below: the endpoint must return the
    // SNAPSHOT, because that is the name the consent text will state.
    name: "Girls Who Code (renamed at every.org)",
    website_url: "https://girlswhocode.com",
    display_description: "Closing the gender gap in technology.",
    ein: "00-0000000",
    image_url: "https://res.cloudinary.com/logo.png",
    is_active: true,
    is_501c3_verified: true,
    total_raised_cents: 0,
    total_backers_count: 0,
  },
  organization_name_snapshot: "Girls Who Code",
  organization_ein_snapshot: "12-3456789",
};

describe("GET /api/v2/podcasts/[id]/beneficiary", () => {
  const profileMaybeSingle = jest.fn();
  const profileEq = jest.fn(() => ({ maybeSingle: profileMaybeSingle }));
  const profileSelect = jest.fn(() => ({ eq: profileEq }));
  const from = jest.fn(() => ({ select: profileSelect }));

  beforeEach(() => {
    jest.clearAllMocks();
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ from });
    (resolveBeneficiary as jest.Mock).mockResolvedValue(RESOLVED);
    profileMaybeSingle.mockResolvedValue({ data: { id: NOMINEE_ID }, error: null });
  });

  function makeReq(query: Record<string, string> = {}) {
    return createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: { id: PODCAST_ID, ...query },
    });
  }

  it("returns the organization, the assignment id and who set it", async () => {
    const { req, res } = makeReq({ nominee_profile_id: NOMINEE_ID });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const { data } = JSON.parse(res._getData());
    expect(data.assignment_id).toBe(RESOLVED.assignment_id);
    expect(data.set_by_role).toBe("admin");
    // Exhaustive on purpose: this is the whole public shape of the card's read, so a field added
    // to the payload has to be added here too rather than travelling unnoticed.
    expect(data.organization).toEqual({
      id: ORG_ID,
      name: "Girls Who Code",
      display_name: null,
      ein: "12-3456789",
      website_url: "https://girlswhocode.com",
      display_description: "Closing the gender gap in technology.",
      long_description: null,
      social_links: null,
      image_url: "https://res.cloudinary.com/logo.png",
      backdrop_image_url: null,
    });
  });

  /**
   * The cause photograph. It travels on the same read as the logo because the card draws both in
   * one pass, and it is CURATED so the common answer is null — which the card renders as its
   * gradient, a designed state rather than a hole.
   */
  it("carries the curated backdrop through to the card", async () => {
    (resolveBeneficiary as jest.Mock).mockResolvedValue({
      ...RESOLVED,
      organization: {
        ...RESOLVED.organization,
        backdrop_image_url: "https://project.supabase.co/storage/v1/object/public/org-logos/backdrops/x/1-cause.jpg",
      },
    });
    const { req, res } = makeReq({ nominee_profile_id: NOMINEE_ID });

    await handler(req, res);

    const { data } = JSON.parse(res._getData());
    expect(data.organization.backdrop_image_url).toBe(
      "https://project.supabase.co/storage/v1/object/public/org-logos/backdrops/x/1-cause.jpg"
    );
  });

  /**
   * A row from a database that has not applied `20260818100000` has no such column at all, which
   * is indistinguishable here from "no admin has uploaded one" — and must be, or the nomination
   * page 500s between the deploy of this code and the migration.
   */
  it("answers null for the backdrop when the column is unset or absent", async () => {
    const withoutColumn = { ...RESOLVED.organization };
    delete (withoutColumn as Record<string, unknown>).backdrop_image_url;
    (resolveBeneficiary as jest.Mock).mockResolvedValue({ ...RESOLVED, organization: withoutColumn });
    const { req, res } = makeReq({ nominee_profile_id: NOMINEE_ID });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const { data } = JSON.parse(res._getData());
    expect(data.organization.backdrop_image_url).toBeNull();
  });

  /**
   * The consent text names the frozen snapshot, and the card the fan reads before
   * pledging has to say the same thing. Returning the live row would let a rename at
   * every.org make the card and the agreement disagree.
   */
  it("returns the frozen snapshot name and EIN, not the live organization's", async () => {
    const { req, res } = makeReq({ nominee_profile_id: NOMINEE_ID });

    await handler(req, res);

    const { data } = JSON.parse(res._getData());
    expect(data.organization.name).toBe("Girls Who Code");
    expect(data.organization.name).not.toContain("renamed");
    expect(data.organization.ein).toBe("12-3456789");
  });

  it("passes an explicit profile id straight through, with no profile lookup", async () => {
    const { req, res } = makeReq({ nominee_profile_id: NOMINEE_ID });

    await handler(req, res);

    expect(resolveBeneficiary).toHaveBeenCalledWith(expect.anything(), PODCAST_ID, NOMINEE_ID);
    expect(from).not.toHaveBeenCalledWith("profiles");
  });

  it("asks for the podcast-level default when no nominee is named", async () => {
    const { req, res } = makeReq();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(resolveBeneficiary).toHaveBeenCalledWith(expect.anything(), PODCAST_ID, null);
  });

  describe("resolving a nominee from the URL identifier", () => {
    it("resolves a profile slug (the only identifier an X-less nominee has)", async () => {
      const { req, res } = makeReq({ nominee_x_handle: "jamie-lee-curtis-1a2b3c" });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(profileEq).toHaveBeenCalledWith("slug", "jamie-lee-curtis-1a2b3c");
      expect(resolveBeneficiary).toHaveBeenCalledWith(expect.anything(), PODCAST_ID, NOMINEE_ID);
    });

    it("falls back to the canonical @lowercase handle", async () => {
      profileMaybeSingle
        .mockResolvedValueOnce({ data: null, error: null })
        .mockResolvedValueOnce({ data: { id: NOMINEE_ID }, error: null });
      const { req, res } = makeReq({ nominee_x_handle: "LexFridman" });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(200);
      expect(profileEq).toHaveBeenCalledWith("x_handle", "@lexfridman");
    });

    /**
     * Falling back to the show's default here would show a fan the wrong charity on the
     * card they are about to pledge against. Refusing is the honest answer.
     */
    it("refuses an unresolvable nominee instead of answering with the show default", async () => {
      profileMaybeSingle.mockResolvedValue({ data: null, error: null });
      const { req, res } = makeReq({ nominee_x_handle: "ghost" });

      await handler(req, res);

      expect(res._getStatusCode()).toBe(404);
      expect(JSON.parse(res._getData()).error).toBe("nominee_not_found");
      expect(resolveBeneficiary).not.toHaveBeenCalled();
    });
  });

  it("answers an unconfigured nomination with the contracted 404", async () => {
    (resolveBeneficiary as jest.Mock).mockRejectedValue(pledgeRequestErrors.noBeneficiary());
    const { req, res } = makeReq({ nominee_profile_id: NOMINEE_ID });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(404);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("pledge_no_beneficiary");
    expect(body.message).toBe("This nomination is not accepting pledges yet.");
    // Deterministic: there is nothing to retry.
    expect(body.message).not.toMatch(/try again/i);
  });

  /**
   * M-b. Without this, `podcast_id=eq.not-a-uuid` comes back 22P02 and the route reported it
   * as "we could not load the recipient" — a 500 that blames the server for a request that
   * can never succeed, and that a caller would reasonably retry.
   */
  it("refuses a malformed podcast id deterministically, not as a 500", async () => {
    const { req, res } = makeReq();
    req.query.id = "not-a-uuid";

    await handler(req, res);

    expect(res._getStatusCode()).toBe(404);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("podcast_not_found");
    expect(body.message).not.toMatch(/try again/i);
    // And nothing was asked of the database.
    expect(resolveBeneficiary).not.toHaveBeenCalled();
  });

  it("requires a podcast id", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET" as RequestMethod,
      query: {},
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).error).toBe("podcast_id_required");
  });

  it("keeps internals off the wire when the read fails", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    (resolveBeneficiary as jest.Mock).mockRejectedValue(
      new Error("connection to db-prod-1.internal refused")
    );
    const { req, res } = makeReq({ nominee_profile_id: NOMINEE_ID });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(500);
    const body = JSON.parse(res._getData());
    expect(body.error).toBe("beneficiary_lookup_failed");
    expect(JSON.stringify(body)).not.toContain("db-prod-1.internal");
    expect(errorSpy).toHaveBeenCalledWith("Failed to resolve nomination beneficiary:", expect.any(Error));
    errorSpy.mockRestore();
  });

  it("returns every beneficiary, primary at the top level, when the nomination has several", async () => {
    const second = {
      ...RESOLVED,
      assignment_id: "assign-2",
      position: 2,
      chosen_by: "speaker" as const,
      organization: { ...RESOLVED.organization, id: "00000000-0000-4000-8000-000000000102", name: "Second" },
      organization_name_snapshot: "Second",
    };
    (resolveBeneficiaries as jest.Mock).mockResolvedValueOnce([RESOLVED, second]);
    const { req, res } = makeReq({ nominee_profile_id: NOMINEE_ID });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const { data } = JSON.parse(res._getData());
    expect(data.organization.id).toBe(RESOLVED.organization.id);
    expect(data.beneficiaries.map((b: { organization: { name: string } }) => b.organization.name)).toEqual([
      RESOLVED.organization_name_snapshot,
      "Second",
    ]);
    expect(data.beneficiaries[1].chosen_by).toBe("speaker");
  });
});
