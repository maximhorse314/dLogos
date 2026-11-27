/** @jest-environment node */
// The kept external vote import's HTTP contract, pinned to the bodies the Pages handler sent (an
// outside caller's contract never changes, refusals included): key, method, CORS, validation, the
// import's own refusals and the success body. The import itself reads Postgres and is pinned on
// PGlite (services/__tests__/pglite/votes.pglite.ts).
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const importVotes = jest.fn();
jest.mock("@/services/votes", () => ({ importVotes: (...a: unknown[]) => importVotes(...a) }));
const submitSeedingEnsure = jest.fn(async () => ({ jobId: "j1" }));
const submitEffect = jest.fn(async () => undefined);
jest.mock("@/services/opsRunner", () => ({ submitSeedingEnsure: (...a: unknown[]) => submitSeedingEnsure(...(a as [])), submitEffect: (...a: unknown[]) => submitEffect(...(a as [])) }));

import { AppError } from "@/lib/errors";
import * as route from "@/app/api/v2/external/upload-votes/route";

const URL_ = "https://dlogos.xyz/api/v2/external/upload-votes";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "Content-Type, X-API-Key" };
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";
let ip = 0;
const call = (method: Method, init: { body?: string; key?: string | null } = {}) => {
  const headers: Record<string, string> = { "x-forwarded-for": `80.0.${Math.floor(++ip / 250)}.${ip % 250}`, "user-agent": "python-requests/2.31" };
  if (init.key !== null) headers["x-api-key"] = init.key ?? "secret";
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return route[method](new Request(URL_, { method, headers, body: init.body }));
};
const post = (body: unknown, key?: string | null) => call("POST", { body: JSON.stringify(body), key });

async function expectRefusal(res: Response, status: number, error: string) {
  expect(res.status).toBe(status);
  for (const [name, value] of Object.entries(CORS)) expect(res.headers.get(name)).toBe(value);
  expect(await res.json()).toEqual({ success: false, error });
}

const IMPORT = {
  message: "Processed 1 votes: 1 succeeded, 0 failed",
  summary: { total: 1, succeeded: 1, failed: 0, skippedRows: 0 },
  results: [{ success: true, nomineeHandle: "@ada", voterHandle: "@fan", isNew: true, nomineeProfileId: "nom-1" }],
  nominationUrls: ["/podcasts/jre/guests/ada"],
  firstVotes: [{ podcastId: "pod-1", nomineeProfileId: "nom-1", xHandle: "@ada" }],
  newSignatureIds: ["sig-1", "sig-2"],
};
const VALID = { podcast_url: "https://dlogos.xyz/podcasts/jre", csv: "commenter_handle,nominee_handle\n@fan,@ada" };

beforeEach(() => {
  jest.clearAllMocks();
  afterQueue.length = 0;
  process.env.EXTERNAL_UPLOAD_SECRET = "secret";
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("POST /api/v2/external/upload-votes (the Pages handler's contract)", () => {
  it("imports the CSV and answers { success, data } with CORS, then seeds each first vote's tags after the response", async () => {
    importVotes.mockResolvedValue(IMPORT);
    const res = await post(VALID);
    expect(res.status).toBe(200);
    for (const [name, value] of Object.entries(CORS)) expect(res.headers.get(name)).toBe(value);
    const { firstVotes: _first, newSignatureIds: _ids, ...data } = IMPORT;
    void _ids;
    void _first;
    expect(await res.json()).toEqual({ success: true, data });
    expect(importVotes).toHaveBeenCalledWith("db", { podcastUrl: VALID.podcast_url, csv: VALID.csv });
    expect(submitSeedingEnsure).not.toHaveBeenCalled();
    await Promise.all(afterQueue.map((task) => task()));
    expect(submitSeedingEnsure).toHaveBeenCalledWith({ scopes: ["nomination"], podcast_id: "pod-1", profile_id: "nom-1", x_handle: "@ada", sections: ["nomination_tags"] });
    // One batched side effect for every signature the import wrote (one Slack summary, not one per row).
    expect(submitEffect).toHaveBeenCalledTimes(1);
    expect(submitEffect).toHaveBeenCalledWith("vote.recorded", { signatureIds: ["sig-1", "sig-2"], source: "import" });
  });

  it("405 for any other method; the preflight is an empty 200 with CORS", async () => {
    for (const method of ["GET", "PUT", "PATCH", "DELETE"] as const) await expectRefusal(await call(method), 405, "Method not allowed");
    const preflight = await call("OPTIONS");
    expect(preflight.status).toBe(200);
    expect(await preflight.text()).toBe("");
    for (const [name, value] of Object.entries(CORS)) expect(preflight.headers.get(name)).toBe(value);
  });

  it("401 for a missing or wrong key, 500 when the server has none, before validating", async () => {
    await expectRefusal(await post({ votes: [] }, null), 401, "Invalid or missing API key");
    await expectRefusal(await post({ votes: [] }, "wrong"), 401, "Invalid or missing API key");
    delete process.env.EXTERNAL_UPLOAD_SECRET;
    await expectRefusal(await post(VALID), 500, "Server configuration error");
    expect(importVotes).not.toHaveBeenCalled();
  });

  it("400 with zod's issues for a bad body; the Pages body parser's plain-text 400 for bad JSON", async () => {
    await expectRefusal(await post({ votes: [] }), 400, "Validation error: podcast_url: Required, csv: Required");
    await expectRefusal(await post({ podcast_url: "", csv: "x" }), 400, "Validation error: podcast_url: Podcast URL or slug is required");
    const badJson = await call("POST", { body: "{not json" });
    expect(badJson.status).toBe(400);
    expect(await badJson.text()).toBe("Invalid JSON");
    expect(importVotes).not.toHaveBeenCalled();
  });

  it("429 after ten a minute from one address", async () => {
    importVotes.mockResolvedValue(IMPORT);
    const headers = { "x-forwarded-for": "99.9.9.9", "x-api-key": "secret", "content-type": "application/json" };
    const once = () => route.POST(new Request(URL_, { method: "POST", headers, body: JSON.stringify(VALID) }));
    for (let i = 0; i < 10; i++) expect((await once()).status).toBe(200);
    await expectRefusal(await once(), 429, "Too many requests. Please try again later.");
  });

  it("the import's own refusals keep their old sentences and statuses", async () => {
    const cases: Array<[AppError, number, string]> = [
      [new AppError("invalid_input", { details: { reason: "podcast_url" } }), 400, "Invalid podcast_url. Provide a dLogos URL (e.g., https://dlogos.xyz/podcasts/my-podcast) or a slug (e.g., my-podcast)"],
      [new AppError("not_found", { details: { reason: "podcast", slug: "nope" } }), 404, "Podcast not found: nope"],
      [new AppError("invalid_input", { details: { reason: "empty" } }), 400, "CSV contains no data rows"],
      [new AppError("invalid_input", { details: { reason: "columns", missing: ["nominee_handle"], found: ["commenter_handle"] } }), 400, "CSV missing required columns: nominee_handle. Found columns: commenter_handle"],
      [new AppError("invalid_input", { details: { reason: "no_rows", rowErrors: 3 } }), 400, "No valid rows in CSV. 3 rows had errors."],
    ];
    for (const [error, status, sentence] of cases) {
      importVotes.mockRejectedValueOnce(error);
      await expectRefusal(await post(VALID), status, sentence);
    }
    importVotes.mockRejectedValueOnce(new Error("connection lost"));
    await expectRefusal(await post(VALID), 500, "Internal server error");
  });
});
