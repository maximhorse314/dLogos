jest.mock("../services/structured", () => ({
  generateStructured: jest.fn(),
  StructuredOutputError: class extends Error {
    rawOutput: string;
    constructor(message: string, rawOutput: string) {
      super(message);
      this.rawOutput = rawOutput;
    }
  },
}));
jest.mock("../campaigns/seeding/hydrateVariables", () => ({
  hydrateVariables: jest.fn(async () => ({ podcast_name: "A", nominee_name: "B" })),
}));
// Use the REAL debug generation (real fixtures), but with a no-op sleep so the
// test doesn't actually wait the simulated 5–30s. The delay itself is covered in
// debugGenerate.test.ts.
jest.mock("../services/structured/debugGenerate", () => {
  const actual = jest.requireActual("../services/structured/debugGenerate");
  return {
    ...actual,
    runDebugGenerate: (key: string) => actual.runDebugGenerate(key, { sleep: async () => {} }),
  };
});
import { runAiGenerateWork } from "../queue/handlers/aiGenerate";
import { generateStructured, StructuredOutputError } from "../services/structured";
import { hydrateVariables } from "../campaigns/seeding/hydrateVariables";
jest.mock("../services/structured/postGenerate", () => ({
  postGenerate: jest.fn(async (_k: string, data: unknown) => ({ data })),
}));
import { postGenerate } from "../services/structured/postGenerate";

const payload = {
  jobId: "j1",
  promptKey: "nomination.why_this_matters",
  context: { podcast_id: "pod1", x_handle: "@guest" },
};

describe("runAiGenerateWork", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns result+stats on success", async () => {
    (generateStructured as jest.Mock).mockResolvedValue({ data: { why_this_matters: "x", sources: [] }, stats: { attempts: 1 } });
    const out = await runAiGenerateWork(payload);
    expect(out).toEqual({ result: { why_this_matters: "x", sources: [] }, stats: { attempts: 1 } });
  });

  it("returns error+rawOutput on StructuredOutputError", async () => {
    (generateStructured as jest.Mock).mockRejectedValue(new StructuredOutputError("bad output", "RAW_TEXT"));
    const out = await runAiGenerateWork(payload);
    expect(out).toEqual({ error: "bad output", result: "RAW_TEXT" });
  });

  it("rethrows unexpected errors (factory will mark failed)", async () => {
    (generateStructured as jest.Mock).mockRejectedValue(new Error("boom"));
    await expect(runAiGenerateWork(payload)).rejects.toThrow("boom");
  });

  it("in debug mode returns dummy data WITHOUT calling the LLM", async () => {
    const out = await runAiGenerateWork({ ...payload, debug: true });
    expect(generateStructured).not.toHaveBeenCalled();
    expect(hydrateVariables).not.toHaveBeenCalled();
    expect(out.error).toBeUndefined();
    // schema-valid dummy payload for the why_this_matters key
    expect(out.result).toMatchObject({ why_this_matters: expect.any(String) });
    expect((out.stats as { debug?: boolean }).debug).toBe(true);
  });
});

describe("runAiGenerateWork postGenerate", () => {
  beforeEach(() => jest.clearAllMocks());

  it("runs postGenerate on real generations and returns its data", async () => {
    (generateStructured as jest.Mock).mockResolvedValue({ data: { catalysts: [] }, stats: { attempts: 1 } });
    (postGenerate as jest.Mock).mockResolvedValueOnce({ data: { catalysts: ["resolved"] }, detail: { rejected: [] } });
    const out = await runAiGenerateWork({ ...payload, promptKey: "nomination.catalysts" });
    expect(postGenerate).toHaveBeenCalledWith("nomination.catalysts", { catalysts: [] }, payload.context);
    expect(out.result).toEqual({ catalysts: ["resolved"] });
    expect(out.stats).toEqual({ attempts: 1, postGenerate: { rejected: [] } });
  });
});
