/**
 * Tests for POST /api/v2/admin/seed?action=save — queue-based path (Phase C).
 *
 * The old `data`/`formatRows` save path has been removed; this file covers the
 * new `queue`+`buildWriteOps` branch exclusively.
 */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/seed/handler";

jest.mock("@/lib/api/adminGate", () => ({
  requireHubAccess: jest.fn(() => Promise.resolve({ adminEmail: "a@dlogos.xyz", serviceClient: {}, role: "admin" })),
  ANY_PODCAST: Symbol("any podcast"),
}));
jest.mock("@/utils/authServer", () => ({
  getDeepAuthUserIds: jest.fn(() => Promise.resolve({ supabaseUserId: "uid-1", email: "a@dlogos.xyz" })),
}));
jest.mock("@/utils/admin/resolveAuthorId", () => ({
  resolveAuthorId: jest.fn(() => Promise.resolve("attr-server")),
}));
// Mock the client module itself: runSaveJob imports submitWrite from
// "@/services/opsRunner/client", and seed.ts's "@/services/opsRunner" re-exports it.
jest.mock("@/services/opsRunner/client", () => ({
  submitGeneration: jest.fn(),
  submitWrite: jest.fn(),
  getJob: jest.fn(),
  OpsRunnerError: class OpsRunnerError extends Error {},
}));

import { resolveAuthorId } from "@/utils/admin/resolveAuthorId";
import { submitWrite } from "@/services/opsRunner";

// Every accepted save logs a structured `save.submitted` line on purpose.
let logSpy: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => logSpy.mockRestore());

async function run(opts: Record<string, unknown>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>(opts as never);
  await handler(req, res);
  return res;
}

// ─── Happy-path: queue body produces buildWriteOps ops + a jobId ─────────────

it("save(queue): topics_questions inserts produce the correct WriteOps", async () => {
  (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w1", deduped: false });
  const res = await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "topics_questions",
      context: { podcast_id: "p1", x_handle: "@n" },
      queue: {
        inserts: [{ type: "question", title: "Q?" }],
        updates: [],
        deletes: [],
      },
    },
  });
  expect(res._getStatusCode()).toBe(200);
  // attribution_id resolved SERVER-SIDE from resolveAuthorId — never from body
  expect(resolveAuthorId).toHaveBeenCalledWith({}, undefined, "uid-1");
  expect(submitWrite).toHaveBeenCalledWith([
    {
      table: "topics",
      action: "insert",
      rows: [
        {
          type: "question",
          title: "Q?",
          description: null,
          podcast_id: "p1",
          speaker_x_handle: "@n",
          creator_id: "attr-server", // from server attribution, NOT from body
          source: "ai",
          is_featured: false,
          categories: [],
          tags: [],
        },
      ],
    },
  ]);
  expect(JSON.parse(res._getData()).data).toEqual({ jobId: "w1", deduped: false });
  expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("\"event\":\"save.submitted\",\"section_id\":\"topics_questions\""));
});

it("save(queue): why_this_matters produces an upsert WriteOp on (podcast_id,x_handle)", async () => {
  (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w2", deduped: false });
  const res = await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "why_this_matters",
      context: { podcast_id: "p1", x_handle: "@n" },
      queue: {
        inserts: [],
        // The loaded single row carries NO id — it's upserted on the conflict key,
        // not updated by id (that was the silent-noop bug).
        updates: [{ why_this_matters: "Because X" }],
        deletes: [],
      },
    },
  });
  expect(res._getStatusCode()).toBe(200);
  expect(submitWrite).toHaveBeenCalledWith([
    {
      table: "podcast_nomination_metadata",
      action: "upsert",
      rows: [{ podcast_id: "p1", x_handle: "@n", why_this_matters: "Because X", sources: [] }],
      onConflict: "podcast_id,x_handle",
    },
  ]);
  expect(JSON.parse(res._getData()).data).toEqual({ jobId: "w2", deduped: false });
});

it("save(queue): attribution_id is resolved server-side, never taken from body", async () => {
  (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w3", deduped: false });
  await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "topics_questions",
      context: { podcast_id: "p1", x_handle: "@n" },
      // Attacker tries to send their own attribution_id — should be ignored
      attribution_id: "attacker-id",
      queue: {
        inserts: [{ type: "statement", title: "S" }],
        updates: [],
        deletes: [],
      },
    },
  });
  // The rows must use "attr-server" (from resolveAuthorId mock), not "attacker-id"
  const [ops] = (submitWrite as jest.Mock).mock.calls[0];
  expect(ops[0].rows[0].creator_id).toBe("attr-server");
});

it("save(queue): deletes produce delete WriteOps for topics", async () => {
  (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w4", deduped: false });
  const res = await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "topics_questions",
      context: { podcast_id: "p1", x_handle: "@n" },
      queue: {
        inserts: [],
        updates: [],
        deletes: ["tid-1", "tid-2"],
      },
    },
  });
  expect(res._getStatusCode()).toBe(200);
  expect(submitWrite).toHaveBeenCalledWith([
    { table: "topics", action: "delete", match: { id: "tid-1" } },
    { table: "topics", action: "delete", match: { id: "tid-2" } },
  ]);
});

// ─── Noop: empty queue returns { jobId: null, noop: true } ──────────────────

it("save(queue): empty queue returns noop without calling submitWrite", async () => {
  const res = await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "topics_questions",
      context: { podcast_id: "p1", x_handle: "@n" },
      queue: { inserts: [], updates: [], deletes: [] },
    },
  });
  expect(res._getStatusCode()).toBe(200);
  expect(submitWrite).not.toHaveBeenCalled();
  expect(JSON.parse(res._getData()).data).toEqual({ jobId: null, noop: true });
  expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("\"event\":\"save.submitted\""));
});

// ─── postAsDlogos propagated to resolveAuthorId ───────────────────────────────

it("save(queue): postAsDlogos:false is forwarded to resolveAuthorId", async () => {
  (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w5", deduped: false });
  await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "why_this_matters",
      context: { podcast_id: "p1", x_handle: "@n" },
      postAsDlogos: false,
      queue: {
        inserts: [],
        updates: [{ id: "row-1", why_this_matters: "Y" }],
        deletes: [],
      },
    },
  });
  expect(resolveAuthorId).toHaveBeenCalledWith({}, false, "uid-1");
});

it("save(queue): postAsDlogos:true is forwarded to resolveAuthorId", async () => {
  (submitWrite as jest.Mock).mockResolvedValue({ jobId: "w5b", deduped: false });
  await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "why_this_matters",
      context: { podcast_id: "p1", x_handle: "@n" },
      postAsDlogos: true,
      queue: {
        inserts: [],
        updates: [{ id: "row-1", why_this_matters: "Y" }],
        deletes: [],
      },
    },
  });
  expect(resolveAuthorId).toHaveBeenCalledWith({}, true, "uid-1");
});

// ─── parseQueue guard: missing / invalid queue → 400 ─────────────────────────

it("save(queue): 400 when queue is missing", async () => {
  const res = await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "topics_questions",
      context: { podcast_id: "p1", x_handle: "@n" },
      // queue omitted
    },
  });
  expect(res._getStatusCode()).toBe(400);
  expect(submitWrite).not.toHaveBeenCalled();
});

it("save(queue): 400 when queue is not an object", async () => {
  const res = await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "topics_questions",
      context: { podcast_id: "p1", x_handle: "@n" },
      queue: "not-an-object",
    },
  });
  expect(res._getStatusCode()).toBe(400);
  expect(submitWrite).not.toHaveBeenCalled();
});

it("save(queue): safe defaults when queue sub-arrays are missing", async () => {
  // inserts/updates/deletes all missing → treated as empty arrays (noop)
  (submitWrite as jest.Mock).mockResolvedValue({ jobId: null, deduped: false });
  const res = await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "topics_questions",
      context: { podcast_id: "p1", x_handle: "@n" },
      queue: {}, // no sub-arrays → defaults to empty
    },
  });
  expect(res._getStatusCode()).toBe(200);
  // empty ops → noop
  expect(JSON.parse(res._getData()).data).toMatchObject({ noop: true });
});

// ─── Error guards ─────────────────────────────────────────────────────────────

it("save(queue): 400 on unknown section_id", async () => {
  const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
  const res = await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "nonexistent",
      context: { podcast_id: "p1", x_handle: "@n" },
      queue: { inserts: [{ type: "statement", title: "X" }], updates: [], deletes: [] },
    },
  });
  expect(res._getStatusCode()).toBe(400);
  expect(submitWrite).not.toHaveBeenCalled();
  expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("\"event\":\"save.invalid\",\"section_id\":\"nonexistent\""));
  errorSpy.mockRestore();
});

it("save(queue): 400 when context is missing", async () => {
  const res = await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "topics_questions",
      queue: { inserts: [{ type: "statement", title: "X" }], updates: [], deletes: [] },
    },
  });
  expect(res._getStatusCode()).toBe(400);
  expect(submitWrite).not.toHaveBeenCalled();
});

it("save(queue): 401 when supabaseUserId is absent", async () => {
  const { getDeepAuthUserIds } = require("@/utils/authServer");
  (getDeepAuthUserIds as jest.Mock).mockResolvedValueOnce({ supabaseUserId: undefined, email: "a@dlogos.xyz" });
  const res = await run({
    method: "POST",
    body: {
      action: "save",
      section_id: "topics_questions",
      context: { podcast_id: "p1", x_handle: "@n" },
      queue: { inserts: [{ type: "statement", title: "X" }], updates: [], deletes: [] },
    },
  });
  expect(res._getStatusCode()).toBe(401);
  expect(submitWrite).not.toHaveBeenCalled();
});
