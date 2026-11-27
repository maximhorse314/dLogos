/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
}));
jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));
jest.mock("@/services/nomineeProfileService", () => ({
  resolveNomineeIdentifier: jest.fn(),
}));
jest.mock("@/services/opsRunner", () => ({
  submitSeedingEnsure: jest.fn(() => Promise.resolve({ jobId: "job-1", deduped: false })),
}));

import * as handlerRoute from "@/app/api/v2/autoseed/route";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { submitSeedingEnsure } from "@/services/opsRunner";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const PODCAST_ID = "11111111-1111-1111-1111-111111111111";
const PROFILE_ID = "22222222-2222-2222-2222-222222222222";

/**
 * The route reads up to four tables (topics, podcasts, podcast_nomination_metadata,
 * profiles), so the fake resolves per table. Taxonomy fields default to SATISFIED
 * (non-empty) so tests that don't care about categories/tags keep their original
 * single-purpose (topics-only) expectations; tests exercising the taxonomy backfill
 * pass empty arrays explicitly.
 */
function mockSupabase(opts: {
  existingTopics?: unknown[];
  podcastExists?: boolean;
  podcastCategories?: string[];
  podcastTags?: string[];
  nominationTags?: string[];
  profileExists?: boolean;
  profileCategories?: string[];
  profileTags?: string[];
}) {
  const topicsChain = {
    eq: jest.fn().mockReturnThis(),
    ilike: jest.fn().mockReturnThis(),
    is: jest.fn().mockReturnThis(),
    limit: jest.fn(() => Promise.resolve({ data: opts.existingTopics ?? [], error: null })),
  };
  const podcastChain = {
    eq: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn(() =>
      Promise.resolve({
        data:
          opts.podcastExists === false
            ? null
            : { id: PODCAST_ID, categories: opts.podcastCategories ?? ["existing"], tags: opts.podcastTags ?? ["existing"] },
        error: null,
      }),
    ),
  };
  const metadataChain = {
    eq: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn(() => Promise.resolve({ data: { tags: opts.nominationTags ?? ["existing"] }, error: null })),
  };
  const profileChain = {
    eq: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn(() =>
      Promise.resolve({
        data:
          opts.profileExists === false
            ? null
            : { id: PROFILE_ID, categories: opts.profileCategories ?? ["existing"], tags: opts.profileTags ?? ["existing"] },
        error: null,
      }),
    ),
  };
  return {
    from: jest.fn((table: string) => ({
      select: jest.fn(() => {
        if (table === "topics") return topicsChain;
        if (table === "podcasts") return podcastChain;
        if (table === "podcast_nomination_metadata") return metadataChain;
        return profileChain;
      }),
    })),
  };
}

function post(body: Record<string, unknown>) {
  return createMocks<NextApiRequest, NextApiResponse>({ method: "POST", body });
}

beforeEach(() => {
  jest.clearAllMocks();
  (submitSeedingEnsure as jest.Mock).mockResolvedValue({ jobId: "job-1", deduped: false });
});

describe("POST /api/v2/autoseed — existing content", () => {
  it("returns existing AI topics as suggestions and queues nothing when taxonomy is also satisfied", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(
      mockSupabase({ existingTopics: [{ title: "Why now?", type: "question" }, { title: "A claim", type: "statement" }] }),
    );
    const { req, res } = post({ podcastId: PODCAST_ID, speakerXHandle: "@guest" });
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValue({ id: PROFILE_ID, x_handle: "@guest" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const { data } = JSON.parse(res._getData());
    expect(data.alreadySeeded).toBe(true);
    expect(data.queued).toBe(false);
    expect(data.suggestions).toEqual([
      { text: "Why now?", type: "question" },
      { text: "A claim", type: "topic" },
    ]);
    expect(submitSeedingEnsure).not.toHaveBeenCalled();
  });
});

describe("POST /api/v2/autoseed — security constraints", () => {
  it("400s with neither a podcastId nor a profileId", async () => {
    const { req, res } = post({});
    await handler(req, res);
    expect(res._getStatusCode()).toBe(400);
    expect(submitSeedingEnsure).not.toHaveBeenCalled();
  });

  it("queues NOTHING when the podcast id does not resolve to a real row", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mockSupabase({ podcastExists: false }));
    const { req, res } = post({ podcastId: PODCAST_ID });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.queued).toBe(false);
    expect(submitSeedingEnsure).not.toHaveBeenCalled();
  });

  it("queues NOTHING for a fabricated speaker handle — the unbounded-spend hole", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mockSupabase({}));
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValue(null);

    const { req, res } = post({ podcastId: PODCAST_ID, speakerXHandle: "@totally-made-up-person" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.queued).toBe(false);
    expect(submitSeedingEnsure).not.toHaveBeenCalled();
  });
});

describe("POST /api/v2/autoseed — topics handoff (unchanged behavior)", () => {
  it("queues the NOMINATION topics section for a resolvable guest", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mockSupabase({}));
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValue({ id: PROFILE_ID, x_handle: "@guest" });

    const { req, res } = post({ podcastId: PODCAST_ID, speakerXHandle: "guest" });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.queued).toBe(true);
    expect(submitSeedingEnsure).toHaveBeenCalledWith({
      scopes: ["nomination"],
      podcast_id: PODCAST_ID,
      profile_id: PROFILE_ID,
      x_handle: "@guest",
      sections: ["topics_questions"],
    });
  });

  it("queues the PODCAST topics section when no guest is named", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mockSupabase({}));
    const { req, res } = post({ podcastId: PODCAST_ID });
    await handler(req, res);

    expect(submitSeedingEnsure).toHaveBeenCalledWith({
      scopes: ["podcast"],
      podcast_id: PODCAST_ID,
      sections: ["podcast_topics_questions"],
    });
    expect(resolveNomineeIdentifier).not.toHaveBeenCalled();
  });

  it("never fails the page view when the worker handoff throws", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mockSupabase({}));
    (submitSeedingEnsure as jest.Mock).mockRejectedValue(new Error("worker unreachable"));

    const { req, res } = post({ podcastId: PODCAST_ID });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    expect(body.data.queued).toBe(false);
    expect(errorSpy).toHaveBeenCalledWith("autoseed failed:", "worker unreachable");
    errorSpy.mockRestore();
  });

  it("rejects a non-POST method", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET" });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(405);
  });
});

describe("POST /api/v2/autoseed — taxonomy backfill", () => {
  it("queues nomination_tags ALONGSIDE topics_questions when both are missing", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mockSupabase({ nominationTags: [] }));
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValue({ id: PROFILE_ID, x_handle: "@guest" });

    const { req, res } = post({ podcastId: PODCAST_ID, speakerXHandle: "@guest" });
    await handler(req, res);

    expect(submitSeedingEnsure).toHaveBeenCalledWith({
      scopes: ["nomination"],
      podcast_id: PODCAST_ID,
      profile_id: PROFILE_ID,
      x_handle: "@guest",
      sections: ["topics_questions", "nomination_tags"],
    });
  });

  it("queues ONLY nomination_tags when AI topics already exist — the fix: this used to short-circuit and never check", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(
      mockSupabase({ existingTopics: [{ title: "Why now?", type: "topic" }], nominationTags: [] }),
    );
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValue({ id: PROFILE_ID, x_handle: "@guest" });

    const { req, res } = post({ podcastId: PODCAST_ID, speakerXHandle: "@guest" });
    await handler(req, res);

    const { data } = JSON.parse(res._getData());
    expect(data.alreadySeeded).toBe(true);
    expect(data.queued).toBe(true);
    expect(submitSeedingEnsure).toHaveBeenCalledWith({
      scopes: ["nomination"],
      podcast_id: PODCAST_ID,
      profile_id: PROFILE_ID,
      x_handle: "@guest",
      sections: ["nomination_tags"],
    });
  });

  it("queues categories ALONGSIDE podcast_topics_questions when the podcast has neither", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(
      mockSupabase({ podcastCategories: [], podcastTags: [] }),
    );
    const { req, res } = post({ podcastId: PODCAST_ID });
    await handler(req, res);

    expect(submitSeedingEnsure).toHaveBeenCalledWith({
      scopes: ["podcast"],
      podcast_id: PODCAST_ID,
      sections: ["podcast_topics_questions", "categories"],
    });
  });

  it("queues categories when the podcast has categories but no tags (does not skip on categories alone)", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(
      mockSupabase({ existingTopics: [{ title: "x", type: "topic" }], podcastCategories: ["ai"], podcastTags: [] }),
    );
    const { req, res } = post({ podcastId: PODCAST_ID });
    await handler(req, res);

    expect(submitSeedingEnsure).toHaveBeenCalledWith({
      scopes: ["podcast"],
      podcast_id: PODCAST_ID,
      sections: ["categories"],
    });
  });
});

describe("POST /api/v2/autoseed — speaker-only scope (no podcastId)", () => {
  it("queues speaker_categories when the profile has neither categories nor tags", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(
      mockSupabase({ profileCategories: [], profileTags: [] }),
    );
    const { req, res } = post({ profileId: PROFILE_ID });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.queued).toBe(true);
    expect(submitSeedingEnsure).toHaveBeenCalledWith({
      scopes: ["speaker"],
      profile_id: PROFILE_ID,
      sections: ["speaker_categories"],
    });
  });

  it("queues nothing when the speaker already has both", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mockSupabase({}));
    const { req, res } = post({ profileId: PROFILE_ID });
    await handler(req, res);

    expect(JSON.parse(res._getData()).data.alreadySeeded).toBe(true);
    expect(submitSeedingEnsure).not.toHaveBeenCalled();
  });

  it("queues nothing for a profile id that doesn't resolve to a real row", async () => {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(mockSupabase({ profileExists: false }));
    const { req, res } = post({ profileId: PROFILE_ID });
    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data.queued).toBe(false);
    expect(submitSeedingEnsure).not.toHaveBeenCalled();
  });
});
