import { stripMarkdown } from "@/utils/stripMarkdown";

/**
 * Organization descriptions are stored text, some of them written by an LLM research
 * prompt that answers in markdown. Rendered as plain text they showed the syntax
 * ("The **Center for AI Safety** (CAIS ..."), so the cause card strips it.
 */
describe("stripMarkdown", () => {
  it("drops emphasis markers and keeps the words", () => {
    expect(stripMarkdown("The **Center for AI Safety** (CAIS) is *non-profit*.")).toBe(
      "The Center for AI Safety (CAIS) is non-profit.",
    );
    expect(stripMarkdown("__Bold__ and _italic_ and ~~gone~~")).toBe("Bold and italic and gone");
  });

  it("keeps a link's text and drops its target", () => {
    expect(stripMarkdown("See [their site](https://safe.ai) for more.")).toBe("See their site for more.");
  });

  it("drops headings, list markers, quotes and code ticks, and joins lines", () => {
    expect(stripMarkdown("## About\n- Research\n* Field-building\n> Quote\nUses `code`.")).toBe(
      "About Research Field-building Quote Uses code.",
    );
  });

  it("leaves underscores and asterisks inside words alone", () => {
    expect(stripMarkdown("snake_case_name and 5*3*2")).toBe("snake_case_name and 5*3*2");
  });

  it("is empty for nothing", () => {
    expect(stripMarkdown(null)).toBe("");
    expect(stripMarkdown("   ")).toBe("");
  });
});
