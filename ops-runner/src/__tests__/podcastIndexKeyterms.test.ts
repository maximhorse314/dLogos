// ops-runner/src/__tests__/podcastIndexKeyterms.test.ts
import { MAX_KEYTERMS } from "../podcastIndex/transcription/deepgram";
import { buildKeyterms, extractNameCandidates, looksLikePersonName } from "../podcastIndex/transcription/keyterms";

describe("extractNameCandidates", () => {
  it("keeps names with inner capitals and apostrophes", () => {
    expect(extractNameCandidates("#2562 - Dan McClellan and Ron DeSantis talk to Conan O'Brien")).toEqual([
      "Dan McClellan",
      "Ron DeSantis",
      "Conan O'Brien",
    ]);
  });
  it("finds runs of 2-4 capitalized words and drops leading filler words", () => {
    expect(extractNameCandidates("#2201 - Mel Gibson")).toEqual(["Mel Gibson"]);
    expect(extractNameCandidates("Elon Musk on Mars, AI and The Future with Lex Fridman")).toEqual(["Elon Musk", "Lex Fridman"]);
    expect(extractNameCandidates("The Joe Rogan Experience")).toEqual(["Joe Rogan Experience"]);
    expect(extractNameCandidates(null)).toEqual([]);
  });
});

describe("looksLikePersonName", () => {
  it.each([
    ["Joe Rogan", true],
    ["lexfridman.com", false],
    ["substack.com", false],
    ["Joe", false],
    ["NPR", false],
    [null, false],
  ])("%s -> %s", (s, want) => expect(looksLikePersonName(s)).toBe(want));
});

describe("buildKeyterms", () => {
  it("puts the host first, then nominees, then title and description names; dedupes case-insensitively", () => {
    expect(
      buildKeyterms({
        host: "Joe Rogan",
        nominees: ["Mel Gibson", "Michael Saylor"],
        title: "#2201 - Mel Gibson",
        description: "Mel Gibson and joe rogan talk with Michael Saylor.",
      }),
    ).toEqual(["Joe Rogan", "Mel Gibson", "Michael Saylor"]);
  });

  it("skips a domain-shaped host and caps the list", () => {
    const nominees = Array.from({ length: 80 }, (_, i) => `Person Number${String.fromCharCode(65 + (i % 26))}${i}`);
    const out = buildKeyterms({ host: "lexfridman.com", nominees, title: "", description: null });
    expect(out[0]).toBe(nominees[0]);
    expect(out).toHaveLength(MAX_KEYTERMS);
  });
});
