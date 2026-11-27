jest.mock("@/services/appConfig", () => ({ getSeedingGuardrails: jest.fn() }));
jest.mock("../campaigns/seeding/hydrateVariables", () => ({
  hydrateVariables: jest.fn(() => Promise.resolve({ podcast_name: "The Analytical Show", nominee_name: "Ada Lovelace", campaign_context: "" })),
}));
jest.mock("../services/structured", () => ({ generateStructured: jest.fn() }));
jest.mock("../services/structured/debugGenerate", () => ({ runDebugGenerate: jest.fn() }));

import { getSeedingGuardrails } from "@/services/appConfig";
import { generateStructured } from "../services/structured";
import { runDebugGenerate } from "../services/structured/debugGenerate";
import { hydrateVariables } from "../campaigns/seeding/hydrateVariables";
import { generateLiteOverviewContent } from "../campaigns/linear/generateOverview";

function guardrails(overrides: Partial<{ adminManagementDisabled: boolean; opsRunnerSeedingDebug: boolean }> = {}) {
  return { adminManagementDisabled: false, opsRunnerSeedingDebug: false, environment: "development", ...overrides };
}

const REAL_OVERVIEW = {
  why_this_campaign: "Because the guest and host share a live disagreement.",
  lite_campaign_goal: "Build visible public demand via one post and one thread.",
  editorial_guardrails: ["Do not declare a verdict."],
  debate_spine: "",
  proof_threshold: [],
};

describe("generateLiteOverviewContent", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails());
    (generateStructured as jest.Mock).mockResolvedValue({ data: REAL_OVERVIEW });
    (hydrateVariables as jest.Mock).mockResolvedValue({ podcast_name: "The Analytical Show", nominee_name: "Ada Lovelace", campaign_context: "" });
  });

  it("hydrates campaign.liteOverview and returns the generated content", async () => {
    const out = await generateLiteOverviewContent({
      podcastId: "pod1",
      profileId: "profile1",
      campaignFields: { "[AI] Why Now Hook": "Budget deadline" },
    });

    expect(hydrateVariables).toHaveBeenCalledWith("campaign.liteOverview", {
      podcast_id: "pod1",
      profile_id: "profile1",
      x_handle: "",
      campaign_fields: { "[AI] Why Now Hook": "Budget deadline" },
    });
    expect(generateStructured).toHaveBeenCalledWith(
      expect.objectContaining({ promptKey: "campaign.liteOverview" }),
    );
    expect(out).toEqual(REAL_OVERVIEW);
  });

  it("returns null without calling the LLM when admin_management_disabled", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails({ adminManagementDisabled: true }));

    const out = await generateLiteOverviewContent({ podcastId: "pod1", profileId: "profile1" });

    expect(out).toBeNull();
    expect(generateStructured).not.toHaveBeenCalled();
    expect(hydrateVariables).not.toHaveBeenCalled();
  });

  it("uses debug generation (no generateStructured call) when opsRunnerSeedingDebug is on", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails({ opsRunnerSeedingDebug: true }));
    (runDebugGenerate as jest.Mock).mockResolvedValue({ result: REAL_OVERVIEW, stats: { debug: true } });

    const out = await generateLiteOverviewContent({ podcastId: "pod1", profileId: "profile1" });

    expect(runDebugGenerate).toHaveBeenCalledWith("campaign.liteOverview");
    expect(generateStructured).not.toHaveBeenCalled();
    expect(out).toEqual(REAL_OVERVIEW);
  });

  it("returns null (never throws) when hydration fails", async () => {
    (hydrateVariables as jest.Mock).mockRejectedValueOnce(new Error("no value for declared vars"));

    const out = await generateLiteOverviewContent({ podcastId: "pod1", profileId: "profile1" });

    expect(out).toBeNull();
  });

  it("returns null (never throws) when generation itself fails", async () => {
    (generateStructured as jest.Mock).mockRejectedValueOnce(new Error("LLM boom"));

    const out = await generateLiteOverviewContent({ podcastId: "pod1", profileId: "profile1" });

    expect(out).toBeNull();
  });
});
