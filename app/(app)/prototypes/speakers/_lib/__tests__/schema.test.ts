import { MockLayerSchema, ResearchDossierSchema, wordCount } from "../schema";
import { makeMock, makeResearch } from "./fixtures";

function researchIssues(mutate: (d: ReturnType<typeof makeResearch>) => void): string[] {
  const d = makeResearch();
  mutate(d);
  const result = ResearchDossierSchema.safeParse(d);
  return result.success ? [] : result.error.issues.map((i) => i.message);
}

describe("ResearchDossierSchema", () => {
  it("accepts a well-formed dossier", () => {
    expect(researchIssues(() => {})).toEqual([]);
  });

  it("rejects a quote longer than 15 words", () => {
    const issues = researchIssues((d) => {
      d.appearances[0].moments[0].quote = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen";
    });
    expect(issues).toContain("a quote is at most 15 words");
  });

  it("rejects an em dash in our prose", () => {
    const issues = researchIssues((d) => {
      d.appearances[0].takeaways[0] = "A point — with a dash.";
    });
    expect(issues).toContain("no em or en dashes in our prose");
  });

  it("rejects an exclamation mark in our prose", () => {
    const issues = researchIssues((d) => {
      d.briefing.items[0].summary = "Big news!";
    });
    expect(issues).toContain("no exclamation marks in our prose");
  });

  it("rejects a malformed YouTube id", () => {
    const issues = researchIssues((d) => {
      d.clips[0].youtubeId = "short";
    });
    expect(issues).toContain("an 11-character YouTube id");
  });

  it("rejects a plain http URL", () => {
    const issues = researchIssues((d) => {
      d.briefing.items[0].url = "http://example.com/x";
    });
    expect(issues).toContain("an https URL");
  });

  it("rejects appearances that are not newest first", () => {
    const issues = researchIssues((d) => {
      d.appearances[1].date = "2026-09-30";
    });
    expect(issues.some((m) => m.startsWith("appearances must be newest first"))).toBe(true);
  });

  it("rejects a moment past the end of its episode", () => {
    const issues = researchIssues((d) => {
      d.appearances[0].moments[0].atSec = 999999;
    });
    expect(issues.some((m) => m.includes("a moment past the episode's end"))).toBe(true);
  });

  it("needs at least four moments across the dossier", () => {
    const issues = researchIssues((d) => {
      d.appearances[3].moments = [];
    });
    expect(issues).toContain("at least 4 timestamped moments across the appearances");
  });

  it("rejects anything dated after the research date", () => {
    const issues = researchIssues((d) => {
      d.briefing.items[0].date = "2026-10-07";
    });
    expect(issues.some((m) => m.includes("dated after the research date"))).toBe(true);
  });

  it("rejects duplicate ids", () => {
    const issues = researchIssues((d) => {
      d.clips[1].id = "clip-0";
    });
    expect(issues).toContain("duplicate id clip-0");
  });
});

describe("MockLayerSchema", () => {
  it("accepts a well-formed mock layer", () => {
    expect(MockLayerSchema.safeParse(makeMock()).success).toBe(true);
  });

  it("needs eight weeks in every series", () => {
    const m = makeMock();
    m.requested[0].weekly = [1, 2, 3];
    expect(MockLayerSchema.safeParse(m).success).toBe(false);
  });

  it("allows campaigns only on the first two causes", () => {
    const m = makeMock();
    m.campaigns[0].causeIndex = 2;
    expect(MockLayerSchema.safeParse(m).success).toBe(false);
  });
});

describe("wordCount", () => {
  it("counts words on whitespace", () => {
    expect(wordCount("  one two\tthree\nfour ")).toBe(4);
  });
});
