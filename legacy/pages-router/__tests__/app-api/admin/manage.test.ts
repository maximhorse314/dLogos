import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

jest.mock("@/lib/api/adminGate", () => ({ requireHubAccess: jest.fn(), ANY_PODCAST: Symbol("any podcast") }));
jest.mock("@/utils/authServer", () => ({ getDeepAuthUserIds: jest.fn(async () => ({ supabaseUserId: "u1" })) }));
jest.mock("@/services/appConfig", () => ({ getSeedingGuardrails: jest.fn(async () => ({ adminManagementDisabled: false })) }));
jest.mock("@/services/opsRunner", () => ({
  getJob: jest.fn(async (id: string) => ({ status: "succeeded", result: null, error: null, id })),
  OpsRunnerError: class OpsRunnerError extends Error {},
}));
jest.mock("@/services/admin/runSaveJob", () => {
  const actual = jest.requireActual("@/services/admin/runSaveJob");
  return {
    ...actual,
    runContentSaveJob: jest.fn(async () => ({ jobId: "job-1" })),
    runPageConfigSaveJob: jest.fn(async () => ({ jobId: "job-2" })),
    runPageConfigBundleSaveJob: jest.fn(async () => ({ jobId: "job-3" })),
  };
});

import handler from "@/app/api/v2/admin/manage/handler";
import { requireHubAccess, ANY_PODCAST } from "@/lib/api/adminGate";
import { runContentSaveJob, OutOfScopeError } from "@/services/admin/runSaveJob";

const mockGate = requireHubAccess as jest.Mock;
const mockSave = runContentSaveJob as jest.Mock;
const PODCAST = "10000000-0000-4000-8000-000000000001";
const client = { tag: "service" };

function gateAs(role: "admin" | "manager") {
  mockGate.mockResolvedValue({ adminEmail: "x@y.z", adminUserId: "u1", serviceClient: client, role });
}

function run(method: "GET" | "POST", init: { query?: Record<string, string | string[]>; body?: Record<string, unknown> }) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method, query: init.query ?? {}, body: init.body });
  return { req, res, done: handler(req, res) };
}

const topicsSave = {
  action: "save",
  section_id: "podcast_topics_questions",
  context: { podcast_id: PODCAST },
  queue: { inserts: [], updates: [], deletes: ["t1"] },
  postAsDlogos: true,
};

beforeEach(() => jest.clearAllMocks());
beforeAll(() => jest.spyOn(console, "error").mockImplementation(() => {}));

describe("/api/v2/admin/manage — podcast managers", () => {
  it("checks a save's grant against its context.podcast_id; a job poll against any podcast", async () => {
    gateAs("admin");
    await run("POST", { body: topicsSave }).done;
    expect(mockGate.mock.calls[0][2].podcastId()).toBe(PODCAST);

    await run("GET", { query: { jobIds: "job-1" } }).done;
    expect(mockGate.mock.calls[1][2].podcastId()).toBe(ANY_PODCAST);
  });

  it("scopes a manager's save to their podcast and never posts it as dLogos", async () => {
    gateAs("manager");
    const { res, done } = run("POST", { body: topicsSave });
    await done;
    expect(res._getStatusCode()).toBe(200);
    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ scopePodcastId: PODCAST, postAsDlogos: false }));
  });

  it("leaves an admin's save unscoped and as they chose", async () => {
    gateAs("admin");
    await run("POST", { body: topicsSave }).done;
    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ scopePodcastId: undefined, postAsDlogos: true }));
  });

  it("answers 403 when a manager's save reaches outside their podcast", async () => {
    gateAs("manager");
    mockSave.mockRejectedValueOnce(new OutOfScopeError());
    const { res, done } = run("POST", { body: topicsSave });
    await done;
    expect(res._getStatusCode()).toBe(403);
    expect(res._getJSONData().message).toMatch(/only change this podcast/);
  });
});
