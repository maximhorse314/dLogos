import { slugifyEpisodeTitle, generateEpisodeSlug } from "@/lib/episodes/slug";

describe("slugifyEpisodeTitle", () => {
  it("lowercases, strips punctuation, hyphenates", () => {
    expect(slugifyEpisodeTitle("Dario Amodei: AI & the Future!")).toBe(
      "dario-amodei-ai-the-future"
    );
  });
  it("strips diacritics", () => {
    expect(slugifyEpisodeTitle("Café Münster")).toBe("cafe-munster");
  });
  it("truncates to 80 chars without trailing hyphen", () => {
    const slug = slugifyEpisodeTitle("a".repeat(60) + " " + "b".repeat(60));
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith("-")).toBe(false);
  });
  it("falls back to 'episode' for empty/symbol-only titles", () => {
    expect(slugifyEpisodeTitle("!!!")).toBe("episode");
  });
});

describe("generateEpisodeSlug", () => {
  it("returns base when unused", () => {
    expect(generateEpisodeSlug("My Show", new Set())).toBe("my-show");
  });
  it("appends -2, -3 on collision", () => {
    const existing = new Set(["my-show", "my-show-2"]);
    expect(generateEpisodeSlug("My Show", existing)).toBe("my-show-3");
  });
});
