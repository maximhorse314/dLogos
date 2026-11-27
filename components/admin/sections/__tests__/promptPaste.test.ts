import {
  buildPromptVars,
  fillTemplate,
  formatPromptForClipboard,
  extractJson,
  parseLLMOutput,
} from "@/components/admin/sections/promptPaste";
import type { ModalContext } from "@/components/admin/manage/types";
import { formatCategorySlugRegistryForPrompt } from "@/constants/categories";

const ctx: ModalContext = {
  podcast_id: "p1",
  podcast_name: "Up First",
  podcast_description: "A daily news podcast",
  x_handle: "@Nasreen",
  nominee_name: "Nasreen M. Adem",
};

describe("buildPromptVars", () => {
  it("maps context to snake_case tokens and strips the @ from x_handle", () => {
    expect(buildPromptVars(ctx)).toEqual({
      podcast_name: "Up First",
      nominee_name: "Nasreen M. Adem",
      x_handle: "Nasreen",
      podcast_description: "A daily news podcast",
      // Constant taxonomy block for the podcast `categories` prompt token.
      category_registry: formatCategorySlugRegistryForPrompt(),
    });
  });

  it("omits podcast_description when absent (left for the admin)", () => {
    const { podcast_description, ...rest } = ctx;
    void podcast_description;
    expect(buildPromptVars(rest as ModalContext)).not.toHaveProperty("podcast_description");
  });
});

describe("fillTemplate", () => {
  it("fills known tokens and leaves unknown ones intact", () => {
    const out = fillTemplate("Hi {{nominee_name}} on {{podcast_name}} — {{missing}}", buildPromptVars(ctx));
    expect(out).toBe("Hi Nasreen M. Adem on Up First — {{missing}}");
  });

  it("tolerates whitespace inside the braces", () => {
    expect(fillTemplate("{{ podcast_name }}", { podcast_name: "X" })).toBe("X");
  });
});

describe("formatPromptForClipboard", () => {
  it("assembles filled system + task sections", () => {
    const text = formatPromptForClipboard(
      { system_prompt: "You cover {{podcast_name}}.", user_prompt: "Profile {{nominee_name}}." },
      ctx,
    );
    expect(text).toBe("## System\nYou cover Up First.\n\n## Task\nProfile Nasreen M. Adem.");
  });

  it("omits an empty system section", () => {
    const text = formatPromptForClipboard({ system_prompt: "", user_prompt: "Do it." }, ctx);
    expect(text).toBe("## Task\nDo it.");
  });

  it("appends the exact output JSON schema when a known promptKey is given", () => {
    const text = formatPromptForClipboard(
      { system_prompt: "", user_prompt: "Profile {{nominee_name}}." },
      ctx,
      "nomination.topics_questions",
    );
    expect(text).toContain("## Output format");
    // The schema is derived from the registry zod schema → mentions the real keys.
    expect(text).toContain("items");
    expect(text).toContain("\"type\"");
  });
});

describe("extractJson", () => {
  it("pulls a JSON object out of surrounding prose", () => {
    expect(extractJson("Sure! Here:\n{\"items\":[]}\nHope that helps")).toBe("{\"items\":[]}");
  });

  it("ignores braces inside string values", () => {
    expect(extractJson("{\"title\":\"a } b\"}")).toBe("{\"title\":\"a } b\"}");
  });

  it("handles a fenced array", () => {
    expect(extractJson("```json\n[{\"a\":1}]\n```")).toBe("[{\"a\":1}]");
  });

  it("returns null when there is no JSON", () => {
    expect(extractJson("no json here")).toBeNull();
  });
});

describe("parseLLMOutput", () => {
  it("maps pasted topics_questions JSON to AI-seeded rows (gold group) via the section adapter", () => {
    const text = "Here you go:\n{\"items\":[{\"type\":\"question\",\"title\":\"Q1\"},{\"type\":\"statement\",\"title\":\"S1\"}]}";
    const res = parseLLMOutput("topics_questions", text);
    expect(res.ok).toBe(true);
    const rows = (res as { ok: true; rows: Array<Record<string, unknown>> }).rows;
    // Pasted content is AI output → every row is marked AI-seeded (_tempId) so it
    // lands in the gold "AI drafted" group, not the purple "New (unsaved)" one.
    expect(rows.every((r) => typeof r._tempId === "string")).toBe(true);
    // ...with the field mapping intact (markers stripped for comparison).
    expect(rows.map(({ _tempId, ...r }) => r)).toEqual([
      { type: "question", title: "Q1" },
      { type: "statement", title: "S1" },
    ]);
  });

  it("maps why_this_matters JSON to a single AI-seeded row carrying body + sources (for replace)", () => {
    const text =
      "Result:\n{\"why_this_matters\":\"Because it matters.\",\"sources\":[{\"title\":\"S1\",\"url\":\"https://x.com/a\"}]}";
    const res = parseLLMOutput("why_this_matters", text);
    expect(res.ok).toBe(true);
    const rows = (res as { ok: true; rows: Array<Record<string, unknown>> }).rows;
    expect(typeof rows[0]._tempId).toBe("string");
    const { _tempId, ...row } = rows[0];
    expect(row).toEqual({
      why_this_matters: "Because it matters.",
      sources: [{ title: "S1", url: "https://x.com/a" }],
    });
  });

  it("errors on empty input", () => {
    expect(parseLLMOutput("topics_questions", "   ")).toEqual({ ok: false, error: expect.any(String) });
  });

  it("errors when no JSON is present", () => {
    const res = parseLLMOutput("topics_questions", "I could not find anything.");
    expect(res.ok).toBe(false);
  });

  it("errors on malformed JSON", () => {
    const res = parseLLMOutput("topics_questions", "{\"items\": [");
    expect(res.ok).toBe(false);
  });

  it("errors when the mapped result has no items", () => {
    const res = parseLLMOutput("topics_questions", "{\"items\":[]}");
    expect(res.ok).toBe(false);
  });
});
