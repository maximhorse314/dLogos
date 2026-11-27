import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

jest.mock("@/lib/api/adminGate", () => ({ requireHubAccess: jest.fn(), ANY_PODCAST: Symbol("any podcast") }));
jest.mock("@/utils/authServer", () => ({ getDeepAuthUserIds: jest.fn(async () => ({ supabaseUserId: "u1" })) }));
jest.mock("@/services/appConfig", () => ({
  getSeedingGuardrails: jest.fn(async () => ({ adminManagementDisabled: false, opsRunnerSeedingDebug: false })),
}));
jest.mock("@/services/opsRunner", () => ({
  submitGeneration: jest.fn(async () => ({ jobId: "gen-1", deduped: false })),
  getJob: jest.fn(async () => ({ status: "succeeded" })),
  OpsRunnerError: class OpsRunnerError extends Error {},
}));
jest.mock("@/services/admin/runSaveJob", () => {
  const actual = jest.requireActual("@/services/admin/runSaveJob");
  return { ...actual, runContentSaveJob: jest.fn(async () => ({ jobId: "job-1" })) };
});

import handler from "@/app/api/v2/admin/seed/handler";
import { requireHubAccess, ANY_PODCAST } from "@/lib/api/adminGate";
import { runContentSaveJob, OutOfScopeError } from "@/services/admin/runSaveJob";
import { submitGeneration } from "@/services/opsRunner";

const mockGate = requireHubAccess as jest.Mock;
const mockSave = runContentSaveJob as jest.Mock;
const PODCAST = "10000000-0000-4000-8000-000000000001";
const PROFILE = "20000000-0000-4000-8000-000000000002";

function asManager() {
  mockGate.mockResolvedValue({ adminEmail: "host@show.fm", adminUserId: "u1", serviceClient: {}, role: "manager" });
}

function run(method: "GET" | "POST", init: { query?: Record<string, string>; body?: Record<string, unknown> }) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method, query: init.query ?? {}, body: init.body });
  return { res, done: handler(req, res) };
}

const save = {
  action: "save",
  section_id: "podcast_topics_questions",
  context: { podcast_id: PODCAST },
  queue: { inserts: [], updates: [], deletes: ["t1"] },
  postAsDlogos: true,
};

beforeAll(() => {
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});
beforeEach(() => jest.clearAllMocks());

describe("/api/v2/admin/seed — podcast managers", () => {
  it("checks a submit against context.podcast_id and a poll against any podcast", async () => {
    asManager();
    await run("POST", { body: save }).done;
    expect(mockGate.mock.calls[0][2].podcastId()).toBe(PODCAST);
    await run("GET", { query: { jobId: "gen-1" } }).done;
    expect(mockGate.mock.calls[1][2].podcastId()).toBe(ANY_PODCAST);
  });

  it("scopes a manager's save to their podcast, credited to them", async () => {
    asManager();
    const { res, done } = run("POST", { body: save });
    await done;
    expect(res._getStatusCode()).toBe(200);
    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ scopePodcastId: PODCAST, postAsDlogos: false }));
  });

  it("answers 403 when the save reaches outside their podcast", async () => {
    asManager();
    mockSave.mockRejectedValueOnce(new OutOfScopeError());
    const { res, done } = run("POST", { body: save });
    await done;
    expect(res._getStatusCode()).toBe(403);
  });

  it("refuses a speaker section outright, generate included", async () => {
    asManager();
    const { res, done } = run("POST", {
      body: { action: "generate", section_id: "speaker_bio", context: { podcast_id: PODCAST, profile_id: PROFILE } },
    });
    await done;
    expect(res._getStatusCode()).toBe(403);
    expect(submitGeneration).not.toHaveBeenCalled();
  });
});
