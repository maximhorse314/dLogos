import { promptRegistry, isPromptKey } from "@/constants/ai_prompt_registry";

const NEW_KEYS = ["nomination.embedded_media", "nomination.updates", "nomination.catalysts"] as const;

describe("ai_prompt_registry", () => {
  it("recognizes the three new prompt keys", () => {
    for (const k of NEW_KEYS) expect(isPromptKey(k)).toBe(true);
  });
  // `guest_identity` replaced the bare `x_handle`: a lone handle rendered as "(@)"
  // for an X-less guest and made instructions like "posts about @{{x_handle}}"
  // meaningless, so those sections generated nothing. The composed block always
  // names the guest and states an absent handle explicitly.
  it("declares the hydrated variables for each new key", () => {
    const BASE = ["podcast_name", "podcast_description", "nominee_name", "guest_identity", "campaign_context"];
    for (const k of NEW_KEYS) {
      // catalysts additionally takes catalyst_kind_instruction (person vs org), added
      // after this assertion was written — hence arrayContaining rather than an exact
      // list, so a section legitimately gaining a var does not fail here.
      expect(promptRegistry[k].declaredVars).toEqual(expect.arrayContaining(BASE));
    }
  });

  // Airtable research context. allowEmpty in hydrateVariables, because only the
  // campaign-activate path has an Airtable row — but every NOMINATION prompt should
  // receive it when it exists, since name-only grounding produced a confidently
  // wrong "why this matters" in staging.
  it("gives every nomination prompt the campaign_context block", () => {
    const nominationKeys = (Object.keys(promptRegistry) as (keyof typeof promptRegistry)[])
      .filter((k) => String(k).startsWith("nomination."));
    expect(nominationKeys.length).toBeGreaterThan(0);
    for (const k of nominationKeys) {
      expect(promptRegistry[k].declaredVars).toContain("campaign_context");
    }
  });

  it("no guest-identifying prompt still depends on a bare x_handle", () => {
    for (const k of [...NEW_KEYS, "speaker.embedded_media"] as const) {
      expect(promptRegistry[k].declaredVars).not.toContain("x_handle");
      expect(promptRegistry[k].declaredVars).toContain("guest_identity");
    }
  });
  it("attaches an output schema to each new key", () => {
    for (const k of NEW_KEYS) expect(promptRegistry[k].outputSchema).toBeDefined();
  });
});
describe("researchBrief", () => {
  const withBrief = (Object.keys(promptRegistry) as (keyof typeof promptRegistry)[]).filter(
    (k) => promptRegistry[k].researchBrief,
  );

  it("nomination.catalysts carries one", () => {
    expect(withBrief).toContain("nomination.catalysts");
  });

  // Testnet 2026-09-28: an open-ended brief got 3 names back from flash-lite. The
  // second call can only pick from the notes, so the count has to be asked for here.
  it("nomination.catalysts asks for a number of people, not an open-ended list", () => {
    expect(promptRegistry["nomination.catalysts"].researchBrief).toMatch(/\b8 to 12\b/);
  });

  it.each(withBrief)("%s: short, declared tokens only, no output-format words", (k) => {
    const brief = promptRegistry[k].researchBrief!;
    // A longer prompt, or one that describes an output format, stops Gemini searching.
    expect(brief.length).toBeLessThan(400);
    const tokens = Array.from(brief.matchAll(/\{\{\s*(\w+)\s*\}\}/g)).map((m) => m[1]);
    for (const t of tokens) expect(promptRegistry[k].declaredVars).toContain(t);
    expect(brief).not.toMatch(/json|schema|format|return exactly/i);
  });
});
