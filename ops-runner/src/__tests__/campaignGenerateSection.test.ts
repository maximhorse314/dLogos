jest.mock("../services/structured", () => ({ generateStructured: jest.fn() }));
jest.mock("../services/structured/postGenerate", () => ({ postGenerate: jest.fn(async (_k: string, data: unknown) => ({ data: { resolved: data } })) }));
// The real debug path sleeps 5-30s to simulate a generation.
jest.mock("../services/structured/debugGenerate", () => ({ runDebugGenerate: jest.fn(async () => ({ result: {} })) }));
import { generateStructured } from "../services/structured";
import { postGenerate } from "../services/structured/postGenerate";
import { generateSection } from "../campaigns/seeding/runCampaignSeeding";

describe("generateSection", () => {
  beforeEach(() => jest.clearAllMocks());

  it("runs postGenerate on a real generation, with the seeding context", async () => {
    (generateStructured as jest.Mock).mockResolvedValue({ data: { catalysts: [] } });
    const ctx = { podcast_id: "pod", profile_id: "nom", x_handle: "", attribution_id: "a" };
    const out = await generateSection("nomination.catalysts", {}, false, ctx);
    expect(postGenerate).toHaveBeenCalledWith("nomination.catalysts", { catalysts: [] }, ctx);
    expect(out.result).toEqual({ resolved: { catalysts: [] } });
  });

  it("never runs postGenerate on debug fixtures (no X lookups for fake people)", async () => {
    await generateSection("nomination.catalysts", null, true, { x_handle: "", attribution_id: "a" });
    expect(postGenerate).not.toHaveBeenCalled();
  });
});
