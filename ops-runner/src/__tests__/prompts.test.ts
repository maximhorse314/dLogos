import {
  assemblePrompt,
  interpolate,
} from "../services/prompts";
import { PromptVarError, UnknownPromptKeyError } from "../services/prompts/types";

jest.mock("@/services/seeding", () => ({ getPrompt: jest.fn() }));
import { getPrompt } from "@/services/seeding";

const row = {
  id: "1",
  key: "nomination.why_this_matters",
  version: 1,
  is_active: true,
  system_prompt: "You write for {{podcast_name}}.",
  user_prompt: "Explain why {{nominee_name}} matters for {{podcast_name}}.",
  provider: "claude",
  model: "claude-opus-4-8",
  tools: [],
  model_params: { temperature: 0.4 },
  description: null,
};

describe("interpolate", () => {
  it("replaces {{vars}} and leaves nothing behind", () => {
    expect(interpolate("hi {{a}} {{b}}", { a: "x", b: "y" })).toBe("hi x y");
  });
});

describe("assemblePrompt", () => {
  beforeEach(() => {
    (getPrompt as jest.Mock).mockReset();
  });

  it("renders system + user with vars and passes provider/model/tools/params", async () => {
    (getPrompt as jest.Mock).mockResolvedValue(row);
    // campaign_context is a declared var for every nomination prompt. assemblePrompt
    // requires each declared var to be PRESENT (`required in vars`), not non-empty —
    // and "" is the normal value on the admin path, which has no Airtable record.
    const rendered = await assemblePrompt("nomination.why_this_matters", {
      podcast_name: "Acme",
      nominee_name: "Ada",
      campaign_context: "",
    });
    expect(rendered.system).toBe("You write for Acme.");
    expect(rendered.user).toBe("Explain why Ada matters for Acme.");
    expect(rendered.provider).toBe("claude");
    expect(rendered.model).toBe("claude-opus-4-8");
    expect(rendered.params).toEqual({ temperature: 0.4 });
  });

  it("throws PromptVarError when a declared var is missing", async () => {
    (getPrompt as jest.Mock).mockResolvedValue(row);
    await expect(
      assemblePrompt("nomination.why_this_matters", { podcast_name: "Acme" }),
    ).rejects.toBeInstanceOf(PromptVarError);
  });

  it("throws UnknownPromptKeyError for a key not in the registry", async () => {
    await expect(
      // @ts-expect-error testing invalid key
      assemblePrompt("nope.key", {}),
    ).rejects.toBeInstanceOf(UnknownPromptKeyError);
  });

  it("throws when the active row has no user_prompt", async () => {
    (getPrompt as jest.Mock).mockResolvedValue({ ...row, user_prompt: null });
    const { PromptNotFoundError } = jest.requireActual("../services/prompts/types");
    // Every declared var must be supplied, or the declared-vars loop throws
    // PromptVarError first and we never reach the missing-user_prompt branch.
    await expect(
      assemblePrompt("nomination.why_this_matters", {
        podcast_name: "A",
        nominee_name: "B",
        campaign_context: "",
      }),
    ).rejects.toBeInstanceOf(PromptNotFoundError);
  });
});

describe("assemblePrompt research brief", () => {
  it("renders the registry research brief for a key that has one", async () => {
    (getPrompt as jest.Mock).mockResolvedValue({ ...row, key: "nomination.catalysts" });
    const out = await assemblePrompt("nomination.catalysts", {
      podcast_name: "The Joe Rogan Experience",
      podcast_description: "d",
      nominee_name: "Michael Saylor",
      guest_identity: "g",
      campaign_context: "",
      catalyst_kind_instruction: "k",
    });
    expect(out.research).toContain("Michael Saylor");
    expect(out.research).toContain("The Joe Rogan Experience");
  });

  it("leaves research undefined for a key without a brief", async () => {
    (getPrompt as jest.Mock).mockResolvedValue(row);
    const out = await assemblePrompt("nomination.why_this_matters", {
      podcast_name: "P",
      nominee_name: "N",
      campaign_context: "",
    });
    expect(out.research).toBeUndefined();
  });
});

describe("getActivePrompt", () => {
  it("answers PromptNotFoundError when the prompt service has no active row (not_found)", async () => {
    const { AppError } = jest.requireActual("@/lib/errors");
    const { PromptNotFoundError } = jest.requireActual("../services/prompts/types");
    (getPrompt as jest.Mock).mockRejectedValue(new AppError("not_found", { details: { key: "nomination.why_this_matters" } }));
    await expect(
      assemblePrompt("nomination.why_this_matters", { podcast_name: "Acme", nominee_name: "Jane", campaign_context: "" }),
    ).rejects.toBeInstanceOf(PromptNotFoundError);
  });
});
