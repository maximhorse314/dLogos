import { contentHash, leaderboardSetHash, normalizeForHash } from "../services/milestones/hash";

describe("normalizeForHash", () => {
  it("strips URLs, because X rewrites every link to t.co", () => {
    expect(normalizeForHash("20 fans want @naval on JRE. Vote: https://dlogos.xyz/podcasts/jre/guests/naval")).toBe(
      "20 fans want @naval on JRE. Vote:",
    );
  });

  it("hashes the same post identically whether the link is ours or t.co", () => {
    const sent = "20 fans want @naval on JRE. Vote: https://dlogos.xyz/podcasts/jre/guests/naval";
    const seen = "20 fans want @naval on JRE. Vote: https://t.co/aBcD1234";
    expect(contentHash(sent)).toBe(contentHash(seen));
  });

  it("unescapes the entities the timeline serves", () => {
    expect(contentHash("Cats &amp; dogs")).toBe(contentHash("Cats & dogs"));
    expect(contentHash("a &lt;b&gt; c")).toBe(contentHash("a <b> c"));
  });

  it("collapses the whitespace a stripped URL leaves behind", () => {
    // "…Vote: <url> now" becomes "…Vote:  now" — two spaces — on one side only.
    expect(contentHash("Vote: https://dlogos.xyz/x now")).toBe(contentHash("Vote: https://t.co/1 now"));
    expect(normalizeForHash("a   b\n\nc")).toBe("a b c");
  });

  it("still distinguishes two genuinely different posts", () => {
    expect(contentHash("20 fans want @naval on JRE.")).not.toBe(contentHash("30 fans want @naval on JRE."));
  });
});

describe("leaderboardSetHash", () => {
  it("matches the detector's formula: ordered ids joined by commas, no counts", () => {
    // Reproduces encode(sha256(convert_to(string_agg(id, ',' ORDER BY rn),'UTF8')),'hex').
    expect(leaderboardSetHash(["a", "b", "c"])).toBe(
      require("crypto").createHash("sha256").update("a,b,c", "utf8").digest("hex"),
    );
  });

  it("is order sensitive: rank order is what the post is about", () => {
    expect(leaderboardSetHash(["a", "b", "c"])).not.toBe(leaderboardSetHash(["b", "a", "c"]));
  });
});
