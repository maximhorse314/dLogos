// constants/__tests__/milestoneRegistry.test.ts
import {
  MILESTONE_RULES,
  DEFAULT_MILESTONE_TEMPLATES,
  rulesFor,
  nextThreshold,
  hydrateMilestoneVariables,
  resolveMilestoneTemplate,
  validateTemplateTokens,
} from "@/constants/milestone_registry";

const sample = {
  entityName: "Michael Saylor",
  podcastName: "The Joe Rogan Experience",
  speakerName: "Michael Saylor",
  speakerHandle: "@saylor",
  href: "https://dlogos.xyz/podcasts/the-joe-rogan-experience/guests/saylor",
  value: 1000,
  extras: { top3: "1. A, 2. B, 3. C", showsCount: "3" },
};

describe("milestone registry", () => {
  it("has 13 rules with unique keys and a kind each", () => {
    const keys = MILESTONE_RULES.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBe(13);
    expect(new Set(MILESTONE_RULES.map((r) => r.entity))).toEqual(new Set(["nomination", "speaker", "podcast"]));
  });

  it("every rule has a default template whose tokens are all hydrated", () => {
    for (const rule of MILESTONE_RULES) {
      const template = DEFAULT_MILESTONE_TEMPLATES[rule.key];
      expect(template).toBeTruthy();
      const vars = hydrateMilestoneVariables(rule.key, sample);
      const tokens = Array.from(template.matchAll(/\{\{(\w+)\}\}/g)).map((m) => m[1]);
      for (const t of tokens) expect(vars[t]).toBeTruthy();
      expect(resolveMilestoneTemplate(template, vars)).not.toMatch(/\{\{/);
    }
  });

  it("declares exactly the variables it hydrates", () => {
    for (const rule of MILESTONE_RULES) {
      const vars = hydrateMilestoneVariables(rule.key, sample);
      expect(Object.keys(vars).sort()).toEqual([...rule.variables].sort());
    }
  });

  // A token the rule does not declare resolves to an empty string; a variable no
  // template spends is one more input the poster can now fail on for nothing.
  it("default templates and rule variables are the same set, both ways", () => {
    for (const rule of MILESTONE_RULES) {
      const tokens = Array.from(DEFAULT_MILESTONE_TEMPLATES[rule.key].matchAll(/\{\{(\w+)\}\}/g)).map((m) => m[1]);
      for (const t of tokens) expect(rule.variables).toContain(t);
      for (const v of rule.variables) expect(tokens).toContain(v);
    }
  });

  it("an empty declared variable throws, unless the caller asks for a partial preview", () => {
    const noTop3 = { ...sample, extras: { showsCount: "3" } };
    expect(() => hydrateMilestoneVariables("podcast.leaderboard", noTop3)).toThrow(/top3 is empty for podcast.leaderboard/);
    expect(hydrateMilestoneVariables("podcast.leaderboard", noTop3, { allowEmpty: true }).top3).toBe("");
  });

  it("pledged_total is money, formatted from cents, with no cents when whole", () => {
    const at = (cents: number) =>
      hydrateMilestoneVariables("nomination.pledge_total", { ...sample, value: cents }).pledged_total;
    expect(at(100000)).toBe("$1,000");
    expect(at(1234567)).toBe("$12,345.67");
  });

  it("rulesFor filters by kind and keeps registry order", () => {
    expect(rulesFor("speaker").map((r) => r.key)).toEqual(["speaker.votes", "speaker.momentum", "speaker.new_show"]);
  });

  it("nextThreshold picks the first ladder value above current", () => {
    expect(nextThreshold([5, 10, 50], 0)).toBe(5);
    expect(nextThreshold([5, 10, 50], 5)).toBe(10);
    expect(nextThreshold([5, 10, 50], 50)).toBeNull();
    expect(nextThreshold([5, 10, 50], 7)).toBe(10);
  });

  it("templates follow the house register", () => {
    for (const t of Object.values(DEFAULT_MILESTONE_TEMPLATES)) {
      expect(t).not.toMatch(/—|!/);
    }
  });

  describe("validateTemplateTokens", () => {
    it("accepts a template whose every token the rule hydrates", () => {
      expect(
        validateTemplateTokens(
          "nomination.votes",
          "{{vote_count}} fans want {{guest_handle}} on {{podcast_name}}: {{link}}",
        ),
      ).toEqual({ ok: true });
    });

    it("accepts a template with no tokens at all", () => {
      expect(validateTemplateTokens("nomination.votes", "Plain text, no tokens.")).toEqual({ ok: true });
    });

    it("names every unknown token, once each, in the order written", () => {
      const result = validateTemplateTokens(
        "nomination.votes",
        "{{shows_count}} for {{guest_handle}}, {{top3}} and {{shows_count}} again",
      );
      expect(result).toEqual({ ok: false, unknown: ["shows_count", "top3"] });
    });

    // A token a DIFFERENT rule hydrates is still unknown here: hydrate only ever
    // returns the rule's OWN variables, so this would post an empty hole.
    it("rejects a token that is real for another rule", () => {
      expect(validateTemplateTokens("podcast.nominations", "{{guest_handle}} {{link}}")).toEqual({
        ok: false,
        unknown: ["guest_handle"],
      });
    });

    it("agrees with hydrateMilestoneVariables about what a rule supplies", () => {
      for (const rule of MILESTONE_RULES) {
        const template = rule.variables.map((v) => `{{${v}}}`).join(" ");
        expect(validateTemplateTokens(rule.key, template)).toEqual({ ok: true });
      }
    });

    it("every seeded default template validates against its own rule", () => {
      for (const rule of MILESTONE_RULES) {
        expect(validateTemplateTokens(rule.key, DEFAULT_MILESTONE_TEMPLATES[rule.key])).toEqual({ ok: true });
      }
    });

    // resolveMilestoneTemplate substitutes on {{name}} with NO padding, so a
    // spaced brace survives into the post verbatim. It is the one failure a
    // reader can see and a name check cannot.
    it("flags a spaced brace even when the name is real", () => {
      expect(validateTemplateTokens("nomination.votes", "{{ vote_count }} fans: {{link}}")).toEqual({
        ok: false,
        unknown: ["vote_count"],
      });
      expect(validateTemplateTokens("nomination.votes", "{{vote_count }} fans: {{link}}").ok).toBe(false);
      expect(validateTemplateTokens("nomination.votes", "{{ vote_count}} fans: {{link}}").ok).toBe(false);
    });

    it("leaves resolveMilestoneTemplate alone: a spaced brace still renders verbatim", () => {
      expect(resolveMilestoneTemplate("{{ vote_count }} and {{vote_count}}", { vote_count: "12" })).toBe(
        "{{ vote_count }} and 12",
      );
    });

    it("throws on a rule key that does not exist", () => {
      expect(() => validateTemplateTokens("nope.nope" as never, "{{link}}")).toThrow(/Unknown milestone rule/);
    });
  });

  /**
   * A momentum rule fires AGAIN every week the level still holds: "50 votes this
   * week" is a fresh fact each week it is true. Shown without saying so, a run of
   * them reads as the same post going out over and over, and the first instinct
   * is to mute a rule that is working.
   */
  it("both momentum rules say in their description that they re-fire weekly", () => {
    const momentum = MILESTONE_RULES.filter((r) => r.metric === "signatures_7d");
    expect(momentum.map((r) => r.key).sort()).toEqual(["podcast.momentum", "speaker.momentum"]);
    for (const rule of momentum) {
      expect(rule.description).toMatch(/each week/i);
    }
  });

  it("nomination.pledge_total is registered but disabled", () => {
    const r = MILESTONE_RULES.find((x) => x.key === "nomination.pledge_total");
    expect(r?.enabledByDefault).toBe(false);
  });
});
