import { podcastSectionTitleOverride, podcastSectionSubtitleOverride } from "@/lib/podcast/sections";

const sections = [
  { id: "dive_deeper", title: "  Go Deeper  ", subtitle: "Custom sub" },
  { id: "spotlight",   title: "", subtitle: "" },
  { id: "top_fans",    /* no title/subtitle fields */ },
];

describe("podcastSectionTitleOverride", () => {
  it("returns the trimmed stored title when present and non-blank", () => {
    expect(podcastSectionTitleOverride(sections, "dive_deeper")).toBe("Go Deeper");
  });

  it("returns undefined when the stored title is blank", () => {
    expect(podcastSectionTitleOverride(sections, "spotlight")).toBeUndefined();
  });

  it("returns undefined when the section has no title field", () => {
    expect(podcastSectionTitleOverride(sections, "top_fans")).toBeUndefined();
  });

  it("returns undefined when the section id is not in the list", () => {
    expect(podcastSectionTitleOverride(sections, "latest_episodes")).toBeUndefined();
  });

  it("returns undefined when sections is not an array", () => {
    expect(podcastSectionTitleOverride(null, "dive_deeper")).toBeUndefined();
    expect(podcastSectionTitleOverride(undefined, "dive_deeper")).toBeUndefined();
  });
});

describe("podcastSectionSubtitleOverride", () => {
  it("returns the trimmed stored subtitle when present and non-blank", () => {
    expect(podcastSectionSubtitleOverride(sections, "dive_deeper")).toBe("Custom sub");
  });

  it("returns null when the stored subtitle is blank (explicit clear)", () => {
    expect(podcastSectionSubtitleOverride(sections, "spotlight")).toBeNull();
  });

  it("returns undefined when the section has no subtitle field", () => {
    expect(podcastSectionSubtitleOverride(sections, "top_fans")).toBeUndefined();
  });

  it("returns undefined when the section id is not in the list", () => {
    expect(podcastSectionSubtitleOverride(sections, "latest_episodes")).toBeUndefined();
  });

  it("returns undefined when sections is not an array", () => {
    expect(podcastSectionSubtitleOverride(null, "dive_deeper")).toBeUndefined();
    expect(podcastSectionSubtitleOverride(undefined, "dive_deeper")).toBeUndefined();
  });
});
