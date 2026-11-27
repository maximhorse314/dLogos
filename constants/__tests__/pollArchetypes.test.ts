import {
  BANNED_QUESTION_PATTERNS,
  POLL_ARCHETYPES,
  POLL_QUESTION_VOICE,
  archetypeInstruction,
  archetypesFor,
  exampleQuestionFor,
  getArchetype,
  isValidArchetypeKey,
  pickArchetype,
  resolveEnabledArchetypes,
  violatesBannedShape,
} from "../pollArchetypes";

describe("poll archetype registry", () => {
  it("has unique keys and at least one shape per subject type", () => {
    const keys = POLL_ARCHETYPES.map((a) => a.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const subject of ["nomination", "speaker", "podcast"] as const) {
      expect(archetypesFor(subject).length).toBeGreaterThan(0);
    }
  });

  it("resolves keys", () => {
    expect(getArchetype("next_guest")?.kind).toBe("guest");
    expect(isValidArchetypeKey("next_guest")).toBe(true);
    expect(isValidArchetypeKey("nope")).toBe(false);
  });

  /**
   * The guardrail that matters: every shipped shape must be about the
   * conversation, never about judging a person. A new archetype cannot be added
   * without clearing this.
   */
  it("no archetype instructs a question shape we ban", () => {
    for (const a of POLL_ARCHETYPES) {
      expect(violatesBannedShape(a.promptFragment)).toBe(false);
      expect(a.promptFragment.length).toBeGreaterThan(20);
    }
  });

  /**
   * The first live run wrote "Which format should the next episode take for X?"
   * about every subject, because debug generation used one fixed fixture and
   * the prompt never said a templated question was a failure. Variety is now a
   * property of the registry, so it is asserted here.
   */
  describe("variety", () => {
    it("every shape carries a distinct example question", () => {
      const examples = POLL_ARCHETYPES.map((a) => a.example);
      expect(new Set(examples).size).toBe(examples.length);
      expect(examples.length).toBeGreaterThanOrEqual(8);
    });

    it("an example is a question about its subject", () => {
      for (const a of POLL_ARCHETYPES) {
        expect(a.example.endsWith("?")).toBe(true);
        expect(violatesBannedShape(a.example)).toBe(false);
        expect(a.example.length).toBeLessThan(120);
      }
    });

    it("not every shape opens with the same word", () => {
      const openers = POLL_ARCHETYPES.map((a) => a.example.split(" ")[0].toLowerCase());
      expect(new Set(openers).size).toBeGreaterThanOrEqual(4);
    });

    it("gives debug two to four usable options per shape", () => {
      for (const a of POLL_ARCHETYPES) {
        expect(a.exampleOptions.length).toBeGreaterThanOrEqual(2);
        expect(a.exampleOptions.length).toBeLessThanOrEqual(4);
        expect(new Set(a.exampleOptions).size).toBe(a.exampleOptions.length);
      }
    });

    /** Most show names already begin with "The", so an article before the
     *  placeholder renders "the The Joe Rogan Experience". */
    it("never puts an article in front of the subject", () => {
      for (const a of POLL_ARCHETYPES) {
        expect(a.example.toLowerCase()).not.toMatch(/\b(the|a|an)\s+\{subject\}/);
      }
      expect(exampleQuestionFor(getArchetype("cause_slice")!, "The Joe Rogan Experience")).not.toMatch(
        /\bthe The\b/,
      );
    });

    /**
     * A subject is a person as often as it is a show, so an example that calls
     * it "it" ships "Where should Elon Musk send its cause slice?".
     */
    it("never refers to the subject as a thing", () => {
      for (const a of POLL_ARCHETYPES) {
        expect(a.example.toLowerCase()).not.toMatch(/\bits\b|\bit\b/);
      }
    });

    it("keeps the house register: no exclamation marks, no em dashes", () => {
      const copy = POLL_ARCHETYPES.flatMap((a) => [a.example, a.promptFragment, ...a.exampleOptions]);
      for (const line of copy.concat(POLL_QUESTION_VOICE)) {
        expect(line).not.toMatch(/[!—]/);
      }
    });
  });

  describe("archetypeInstruction", () => {
    it("puts the subject in the example and carries the swap test", () => {
      const shape = getArchetype("which_mic")!;
      expect(exampleQuestionFor(shape, "Michael Saylor")).toContain("Michael Saylor");
      expect(exampleQuestionFor(shape, "Michael Saylor")).not.toContain("{subject}");

      const instruction = archetypeInstruction(shape, "Michael Saylor");
      expect(instruction).toContain(shape.promptFragment);
      expect(instruction).toContain("Michael Saylor");
      // The line that stops the templated question.
      expect(instruction).toMatch(/swapped into your question/);
      // And it tells the model not to reuse the example, or every poll copies it.
      expect(instruction).toMatch(/do not reuse/i);
    });

    it("degrades rather than printing a placeholder when the name is missing", () => {
      expect(exampleQuestionFor(getArchetype("which_mic")!, "")).not.toContain("{subject}");
    });
  });

  it("catches the question shapes we refuse to publish", () => {
    const banned = [
      "Is Michael Saylor lying about his holdings?",
      "Do you trust him after this week?",
      "Does he deserve jail for it?",
      "Who is worse on this issue?",
      "Should we cancel him?",
    ];
    for (const q of banned) expect(violatesBannedShape(q)).toBe(true);
  });

  it("passes the shapes we do publish", () => {
    const fine = [
      "Which mic should Saylor take first?",
      "What should Lily Tang Williams open with?",
      "Should the next episode be a two-parter?",
      "Where should this room's cause slice route?",
    ];
    for (const q of fine) expect(violatesBannedShape(q)).toBe(false);
  });

  it("has a pattern for each banned family", () => {
    expect(BANNED_QUESTION_PATTERNS.length).toBeGreaterThanOrEqual(5);
  });
});

describe("pickArchetype", () => {
  it("prefers a shape that is not already open", () => {
    const open = ["which_mic", "which_mic", "which_mic"];
    const picked = pickArchetype("speaker", open, undefined, 0);
    expect(picked).not.toBeNull();
    expect(picked?.key).not.toBe("which_mic");
  });

  it("is deterministic for the same inputs", () => {
    const a = pickArchetype("nomination", [], undefined, 7);
    const b = pickArchetype("nomination", [], undefined, 7);
    expect(a?.key).toBe(b?.key);
  });

  it("honours the enabled list and returns null when nothing applies", () => {
    const only = pickArchetype("speaker", [], ["which_mic"], 3);
    expect(only?.key).toBe("which_mic");
    // next_guest is podcast-only, so a speaker run restricted to it has nothing.
    expect(pickArchetype("speaker", [], ["next_guest"], 1)).toBeNull();
  });
});

describe("resolveEnabledArchetypes", () => {
  /**
   * The bug this replaces: settings stored the ENABLED list, so the seven
   * shapes that existed when the config was first saved were frozen in and
   * three added later could never be picked.
   */
  it("turns on every shape in the registry by default", () => {
    expect(resolveEnabledArchetypes({}).sort()).toEqual(POLL_ARCHETYPES.map((a) => a.key).sort());
    expect(resolveEnabledArchetypes({ disabledArchetypes: [] })).toHaveLength(POLL_ARCHETYPES.length);
  });

  it("turns on a shape added after the config was saved", () => {
    // A config that predates news_hook/setting/bring_one_thing has no opinion
    // about them, so they must be on.
    const enabled = resolveEnabledArchetypes({ disabledArchetypes: ["episode_shape"] });
    for (const key of ["news_hook", "setting", "bring_one_thing"]) {
      expect(enabled).toContain(key);
    }
  });

  it("honours what an admin turned off", () => {
    const enabled = resolveEnabledArchetypes({ disabledArchetypes: ["cause_slice", "pairing_test"] });
    expect(enabled).not.toContain("cause_slice");
    expect(enabled).not.toContain("pairing_test");
    expect(enabled).toContain("next_guest");
  });

  it("ignores an unknown key rather than dropping a real shape", () => {
    expect(resolveEnabledArchetypes({ disabledArchetypes: ["nope"] })).toHaveLength(POLL_ARCHETYPES.length);
  });
});
