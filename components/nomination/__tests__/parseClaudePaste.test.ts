import { parseClaudePaste } from "../parseClaudePaste";

describe("parseClaudePaste", () => {
  it("parses a clean JSON object", () => {
    const input = JSON.stringify({
      why_this_matters: "Foo. Bar.\n\nBaz. Qux.",
      sources: [
        { title: "NYT", url: "https://nyt.com/a" },
        { title: "BBC", url: "https://bbc.com/b" },
      ],
    });
    const out = parseClaudePaste(input);
    expect(out.error).toBeUndefined();
    expect(out.whyThisMatters).toBe("Foo. Bar.\n\nBaz. Qux.");
    expect(out.sources).toEqual([
      { title: "NYT", url: "https://nyt.com/a" },
      { title: "BBC", url: "https://bbc.com/b" },
    ]);
  });

  it("strips a ```json fence wrapper", () => {
    const json = JSON.stringify({ why_this_matters: "X.", sources: [] });
    const out = parseClaudePaste("```json\n" + json + "\n```");
    expect(out.error).toBeUndefined();
    expect(out.whyThisMatters).toBe("X.");
  });

  it("ignores stray preamble around the JSON", () => {
    const json = JSON.stringify({ why_this_matters: "Y.", sources: [] });
    const out = parseClaudePaste("Sure, here you go:\n" + json + "\nLet me know if you need more!");
    expect(out.error).toBeUndefined();
    expect(out.whyThisMatters).toBe("Y.");
  });

  it("drops invalid sources but keeps valid ones", () => {
    const input = JSON.stringify({
      why_this_matters: "Z.",
      sources: [
        { title: "Good", url: "https://good.com" },
        { title: 123, url: "https://bad-title.com" },
        { title: "Bad URL", url: "ftp://bad-protocol.com" },
        { title: "Missing URL" },
        { title: "Plain text" },
      ],
    });
    const out = parseClaudePaste(input);
    expect(out.sources).toEqual([{ title: "Good", url: "https://good.com" }]);
  });

  it("errors when JSON is malformed", () => {
    const out = parseClaudePaste("{ not json");
    expect(out.error).toMatch(/Invalid JSON/);
  });

  it("errors when no { is found", () => {
    const out = parseClaudePaste("no object here");
    expect(out.error).toMatch(/Couldn't find/);
  });

  it("errors when why_this_matters is missing or empty", () => {
    const out = parseClaudePaste(JSON.stringify({ why_this_matters: "", sources: [] }));
    expect(out.error).toMatch(/missing/);
  });
});
