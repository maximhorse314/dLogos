import {
  SEED_TOOLS,
  toolsForProvider,
  toolIdsFromMarkers,
  markersFromToolIds,
  sameToolIds,
} from "../seedTools";

describe("seedTools registry", () => {
  it("exposes web_search + x_search with user-facing labels", () => {
    const ids = SEED_TOOLS.map((t) => t.id);
    expect(ids).toEqual(["web_search", "x_search"]);
    expect(SEED_TOOLS.find((t) => t.id === "web_search")?.label).toBe("Web search");
  });

  it("toolsForProvider returns only adapter-supported tools", () => {
    expect(toolsForProvider("claude").map((t) => t.id)).toEqual(["web_search"]);
    expect(toolsForProvider("grok").map((t) => t.id)).toEqual(["web_search", "x_search"]);
    // google maps web_search → Google Search grounding (providers/google.ts).
    expect(toolsForProvider("google").map((t) => t.id)).toEqual(["web_search"]);
    // openai's chat.completions and deepseek have no server-side search tool;
    // their adapters drop the marker, so offering it would be a lie.
    expect(toolsForProvider("openai").map((t) => t.id)).toEqual([]);
    expect(toolsForProvider("deepseek").map((t) => t.id)).toEqual([]);
  });

  it("round-trips markers <-> ids in canonical order, ignoring unknowns", () => {
    expect(toolIdsFromMarkers([{ type: "x_search" }, { type: "web_search" }, { type: "bogus" }]))
      .toEqual(["web_search", "x_search"]);
    expect(markersFromToolIds(["x_search", "web_search"])).toEqual([
      { type: "web_search" },
      { type: "x_search" },
    ]);
    expect(toolIdsFromMarkers(null)).toEqual([]);
    expect(toolIdsFromMarkers("nope")).toEqual([]);
  });

  it("sameToolIds is order-independent", () => {
    expect(sameToolIds(["web_search", "x_search"], ["x_search", "web_search"])).toBe(true);
    expect(sameToolIds(["web_search"], ["web_search", "x_search"])).toBe(false);
  });
});
