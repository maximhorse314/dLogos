import { personKey, normalizePersonName } from "@/services/webPeopleSearch/personKey";
import { parseLlmPeople } from "@/services/webPeopleSearch/parse";

const sam = {
  name: "Sam Altman",
  headline: "CEO of OpenAI",
  profiles: [
    { platform: "x" as const, url: "https://x.com/sama", handle: "sama" },
    { platform: "wikipedia" as const, url: "https://en.wikipedia.org/wiki/Sam_Altman" },
  ],
};

describe("personKey", () => {
  it("is stable across profile order permutations", () => {
    const reversed = { ...sam, profiles: [...sam.profiles].reverse() };
    expect(personKey(sam)).toBe(personKey(reversed));
    expect(personKey(sam)).toMatch(/^[a-f0-9]{16}$/);
  });
  it("differs by name and by profile set", () => {
    expect(personKey({ ...sam, name: "Sam Bankman" })).not.toBe(personKey(sam));
    expect(personKey({ ...sam, profiles: [] })).not.toBe(personKey(sam));
  });
  it("normalizes name case/whitespace", () => {
    expect(normalizePersonName("  Sam   ALTMAN ")).toBe("sam altman");
    expect(personKey({ ...sam, name: " sam  ALTMAN " })).toBe(personKey(sam));
  });
});

describe("parseLlmPeople", () => {
  it("parses plain and fenced JSON", () => {
    const json = JSON.stringify({ people: [sam] });
    expect(parseLlmPeople(json)).toHaveLength(1);
    expect(parseLlmPeople("```json\n" + json + "\n```")).toHaveLength(1);
  });
  it("drops invalid people, coerces bad platform to 'other', caps at 5", () => {
    const people = [
      sam,
      { name: "", headline: "x", profiles: [] },                    // dropped: empty name
      { ...sam, name: "P3", profiles: [{ platform: "myspace", url: "https://a.b/c" }] }, // platform → other
      { ...sam, name: "P4" }, { ...sam, name: "P5" }, { ...sam, name: "P6" }, { ...sam, name: "P7" },
    ];
    const out = parseLlmPeople(JSON.stringify({ people }));
    expect(out.length).toBe(5);
    expect(out.find((p) => p.name === "P3")!.profiles[0].platform).toBe("other");
  });
  it("dedupes identical people (same personKey)", () => {
    const out = parseLlmPeople(JSON.stringify({ people: [sam, { ...sam }] }));
    expect(out).toHaveLength(1);
  });
  it("returns [] on garbage", () => {
    expect(parseLlmPeople("I could not find anyone.")).toEqual([]);
  });
  it("extracts JSON from prose-wrapped fenced output (web_search interleaved text)", () => {
    // Verbatim shape observed live from Haiku with the web_search tool on
    // 2026-07-02: prose text blocks concatenated before the fenced answer.
    const raw =
      "Now let me search for Sam Altman's X profile image and verify other profile information:" +
      "Based on my search results, I have confirmed information about Sam Altman. He is a well-known, " +
      "singular individual - the CEO of OpenAI. Let me compile the response:\n\n```json\n" +
      JSON.stringify({ people: [sam] }) +
      "\n```";
    const out = parseLlmPeople(raw);
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe("Sam Altman");
  });
  it("extracts bare (unfenced) JSON embedded after prose", () => {
    const raw = "Here is what I found:\n" + JSON.stringify({ people: [sam] }) + "\nHope that helps!";
    const out = parseLlmPeople(raw);
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe("Sam Altman");
  });
});
