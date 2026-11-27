jest.mock("@/lib/api/adminGate", () => ({ requireAdmin: jest.fn(), requireHubAccess: jest.fn(), ANY_PODCAST: Symbol("any podcast") }));
jest.mock("@/services/aiPrompts/promptAdminService", () => ({
  listActivePrompts: jest.fn(),
  getActivePromptByKey: jest.fn(),
  upsertActivePrompt: jest.fn(),
}));

import { requireAdmin, requireHubAccess } from "@/lib/api/adminGate";
import {
  listActivePrompts,
  getActivePromptByKey,
  upsertActivePrompt,
} from "@/services/aiPrompts/promptAdminService";
import listHandler from "@/app/api/v2/admin/ai-prompts/handler";
import keyHandler from "@/app/api/v2/admin/ai-prompts/[key]/handler";

function mockReqRes(method: string, query: Record<string, unknown> = {}, body: unknown = undefined) {
  const req = { method, query, body } as never;
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
  };
  return { req, res };
}

const okGate = { adminEmail: "a@dlogos.xyz", serviceClient: {} };

beforeEach(() => jest.clearAllMocks());

describe("GET /ai-prompts (list)", () => {
  // The list is read-only, so podcast managers pass too (hub gate, any podcast).
  it("asks the hub gate for any podcast", async () => {
    (requireHubAccess as jest.Mock).mockResolvedValue(null);
    const { req, res } = mockReqRes("GET");
    await listHandler(req, res as never);
    expect((requireHubAccess as jest.Mock).mock.calls[0][2].podcastId()).toEqual(expect.any(Symbol));
    expect(requireAdmin).not.toHaveBeenCalled();
  });

  it("bails when the admin gate fails (gate already responded)", async () => {
    (requireHubAccess as jest.Mock).mockResolvedValue(null);
    const { req, res } = mockReqRes("GET");
    await listHandler(req, res as never);
    expect(listActivePrompts).not.toHaveBeenCalled();
  });

  it("returns the augmented rows on success", async () => {
    (requireHubAccess as jest.Mock).mockResolvedValue(okGate);
    (listActivePrompts as jest.Mock).mockResolvedValue([{ key: "k" }]);
    const { req, res } = mockReqRes("GET");
    await listHandler(req, res as never);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ success: true, data: [{ key: "k" }] });
  });
});

describe("GET /ai-prompts (failure)", () => {
  it("returns a stable code + user message, never the raw exception text", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    (requireHubAccess as jest.Mock).mockResolvedValue(okGate);
    (listActivePrompts as jest.Mock).mockRejectedValue(new Error("relation \"ai_prompts\" does not exist"));
    const { req, res } = mockReqRes("GET");
    await listHandler(req, res as never);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({
      success: false,
      error: "ai_prompts_list_failed",
      message: "Couldn't load prompts. Please try again.",
    });
  });
});

describe("GET /ai-prompts/[key]", () => {
  it("404s when there is no active prompt", async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(okGate);
    (getActivePromptByKey as jest.Mock).mockResolvedValue(null);
    const { req, res } = mockReqRes("GET", { key: "nomination.why_this_matters" });
    await keyHandler(req, res as never);
    expect(res.statusCode).toBe(404);
  });

  it("returns the row on success", async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(okGate);
    (getActivePromptByKey as jest.Mock).mockResolvedValue({ key: "nomination.why_this_matters" });
    const { req, res } = mockReqRes("GET", { key: "nomination.why_this_matters" });
    await keyHandler(req, res as never);
    expect(res.statusCode).toBe(200);
    expect((res.body as { data: unknown }).data).toEqual({ key: "nomination.why_this_matters" });
  });
});

describe("PUT /ai-prompts/[key]", () => {
  it("400s on an unknown field (strict schema)", async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(okGate);
    const { req, res } = mockReqRes("PUT", { key: "k" }, { bogus: true });
    await keyHandler(req, res as never);
    expect(res.statusCode).toBe(400);
    expect(upsertActivePrompt).not.toHaveBeenCalled();
  });

  it("upserts and returns the row (updates existing or creates if missing)", async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(okGate);
    (upsertActivePrompt as jest.Mock).mockResolvedValue({ key: "k", user_prompt: "new" });
    const { req, res } = mockReqRes("PUT", { key: "k" }, { user_prompt: "new", provider: "grok" });
    await keyHandler(req, res as never);
    expect(res.statusCode).toBe(200);
    expect(upsertActivePrompt).toHaveBeenCalledWith({}, "k", { user_prompt: "new", provider: "grok" });
    expect((res.body as { data: unknown }).data).toEqual({ key: "k", user_prompt: "new" });
  });
});
