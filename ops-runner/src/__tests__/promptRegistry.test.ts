import { promptRegistry } from "@/constants/ai_prompt_registry";

describe("promptRegistry", () => {
  it("exposes the seeded keys with a schema and declared vars", () => {
    const why = promptRegistry["nomination.why_this_matters"];
    expect(why).toBeDefined();
    expect(why.declaredVars).toEqual(
      expect.arrayContaining(["podcast_name", "nominee_name"]),
    );
    // outputSchema must be a usable zod schema
    expect(why.outputSchema.safeParse({ why_this_matters: "x", sources: [] }).success).toBe(true);
  });

  it("topics key validates a well-formed items payload", () => {
    const topics = promptRegistry["nomination.topics_questions"];
    const ok = topics.outputSchema.safeParse({
      items: [{ type: "question", title: "Why now?" }],
    });
    expect(ok.success).toBe(true);
  });
});
