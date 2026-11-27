import { fetchActivePrompts, savePromptEdits } from "@/components/admin/seeding/promptClient";
// The seeding Server Actions over this test's fake backend (a fetch mock).
jest.mock("@/app/_shared/admin/seedingActions", () => require("@/components/admin/seeding/__tests__/helpers/seedingActionsOverFetch"));

const okJson = (data: unknown) => ({ ok: true, json: async () => ({ success: true, error: null, data }) });
const errJson = (status: number, error: string) => ({ ok: false, status, json: async () => ({ success: false, error, data: null }) });

afterEach(() => jest.restoreAllMocks());

describe("fetchActivePrompts", () => {
  it("GETs the list with a bearer token and returns the array", async () => {
    const fetchMock = jest.fn().mockResolvedValue(okJson([{ key: "nomination.updates" }]));
    global.fetch = fetchMock as never;
    const rows = await fetchActivePrompts("tok");
    expect(rows).toEqual([{ key: "nomination.updates" }]);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v2/admin/ai-prompts",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer tok" }),
      }),
    );
  });

  it("throws on an error response", async () => {
    global.fetch = jest.fn().mockResolvedValue(errJson(500, "nope")) as never;
    await expect(fetchActivePrompts("tok")).rejects.toThrow("nope");
  });
});

describe("savePromptEdits", () => {
  it("PUTs the patch as JSON and returns the updated row", async () => {
    const fetchMock = jest.fn().mockResolvedValue(okJson({ key: "k", user_prompt: "new" }));
    global.fetch = fetchMock as never;
    const row = await savePromptEdits("k", { user_prompt: "new", provider: "grok" }, "tok");
    expect(row.user_prompt).toBe("new");
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("PUT");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({ user_prompt: "new", provider: "grok" });
  });
});
