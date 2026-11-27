jest.mock("../services/catalysts", () => ({ resolveGeneratedCatalysts: jest.fn() }));
import { resolveGeneratedCatalysts } from "../services/catalysts";
import { postGenerate } from "../services/structured/postGenerate";

describe("postGenerate", () => {
  beforeEach(() => jest.clearAllMocks());

  it("resolves catalysts and reports the rejections", async () => {
    (resolveGeneratedCatalysts as jest.Mock).mockResolvedValue({
      data: { catalysts: [] },
      rejected: [{ name: "X", handle: "x", reason: "not_found" }],
    });
    const ctx = { podcast_id: "pod", profile_id: "nom", x_handle: "" };
    const out = await postGenerate("nomination.catalysts", { catalysts: [{ name: "X", comment: "c", x_handle: "x" }] }, ctx);
    expect(resolveGeneratedCatalysts).toHaveBeenCalledWith(
      expect.objectContaining({ catalysts: [expect.objectContaining({ name: "X", catalyst_profile_id: null })] }),
      ctx,
    );
    expect(out).toEqual({ data: { catalysts: [] }, detail: { rejected: [{ name: "X", handle: "x", reason: "not_found" }] } });
  });

  it("passes every other prompt key through untouched", async () => {
    const data = { why_this_matters: "x", sources: [] };
    expect(await postGenerate("nomination.why_this_matters", data, { x_handle: "" })).toEqual({ data });
    expect(resolveGeneratedCatalysts).not.toHaveBeenCalled();
  });
});
