// ops-runner/src/__tests__/podcastIndexIdentifyCases.test.ts
import { IdentifyCaseSchema, pickMatches, type IdentifyCase } from "../podcastIndex/speakers/identifyCases";

const base: IdentifyCase = {
  name: "John Smith",
  descriptor: "former CIA officer",
  showName: "The Show",
  episodeTitle: "#12 - John Smith",
  expected: { xHandle: "@jsmith_cia", wikipediaUrl: null },
  labelledBy: "ankit",
  labelledAt: "2026-10-15",
};
const person = (profiles: Array<{ platform: "x" | "wikipedia"; url: string; handle?: string }>) => ({ name: "John Smith", headline: "", profiles, person_key: "k" });

describe("identification cases", () => {
  it("a case must name the right person, or say none is right", () => {
    expect(IdentifyCaseSchema.safeParse({ ...base, expected: { xHandle: null, wikipediaUrl: null } }).success).toBe(false);
    expect(IdentifyCaseSchema.safeParse({ ...base, expected: null }).success).toBe(true);
  });

  it("matches the picked person by X handle or Wikipedia URL", () => {
    expect(pickMatches(base, person([{ platform: "x", url: "https://x.com/JSmith_CIA" }]))).toBe(true);
    expect(pickMatches(base, person([{ platform: "x", url: "https://x.com/jsmith_actor" }]))).toBe(false);
    const wiki = { ...base, expected: { xHandle: null, wikipediaUrl: "https://en.wikipedia.org/wiki/John_Smith_(spy)" } };
    expect(pickMatches(wiki, person([{ platform: "wikipedia", url: "https://en.wikipedia.org/wiki/John_Smith_(spy)/" }]))).toBe(true);
  });

  it("a case with no right person passes only when nobody was picked", () => {
    expect(pickMatches({ ...base, expected: null }, null)).toBe(true);
    expect(pickMatches({ ...base, expected: null }, person([]))).toBe(false);
    expect(pickMatches(base, null)).toBe(false);
  });
});
