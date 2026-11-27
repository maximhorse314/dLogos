import { parseShareLinkKey, shareLinkFromAlias, shareLinkKey, shareLinkLabel, shortShareUrl } from "../shareLink";

describe("shareLinkLabel / shareLinkFromAlias", () => {
  it("prints without a scheme, like the domain it replaces", () => {
    expect(shareLinkLabel("michael-on-lex-fridman")).toBe("dlogos.xyz/d/michael-on-lex-fridman");
  });

  it("builds the absolute URL from the origin", () => {
    expect(shareLinkFromAlias("x-on-y", "https://testnet.dlogos.xyz")).toEqual({
      alias: "x-on-y",
      url: "https://testnet.dlogos.xyz/d/x-on-y",
      label: "dlogos.xyz/d/x-on-y",
    });
  });
});

describe("shareLinkKey", () => {
  it("round-trips and lowercases", () => {
    const key = shareLinkKey({ kind: "nomination", podcast: "ABC-uuid", profile: "@Saylor" });
    expect(key).toBe("nomination~abc-uuid~@saylor");
    expect(parseShareLinkKey(key!)).toEqual({ kind: "nomination", podcast: "abc-uuid", profile: "@saylor" });
  });

  it("refuses a ref that is incomplete for its kind", () => {
    expect(shareLinkKey({ kind: "nomination", podcast: "p" })).toBeNull();
    expect(shareLinkKey({ kind: "podcast", podcast: "  " })).toBeNull();
    expect(shareLinkKey({ kind: "speaker", profile: "s" })).toBe("speaker~~s");
  });

  it("rejects a malformed key", () => {
    expect(parseShareLinkKey("nomination~p")).toBeNull();
    expect(parseShareLinkKey("episode~p~q")).toBeNull();
  });
});

describe("shortShareUrl", () => {
  const nom = "https://dlogos.xyz/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-62a357";

  it("rewrites the nomination page and keeps the query", () => {
    expect(shortShareUrl(`${nom}?ref=abc&t=gc`, "michael-on-joe-rogan-experience", "nomination")).toBe(
      "https://dlogos.xyz/d/michael-on-joe-rogan-experience?ref=abc&t=gc",
    );
  });

  it("accepts a trailing slash", () => {
    expect(shortShareUrl(`${nom}/`, "a-on-b", "nomination")).toBe("https://dlogos.xyz/d/a-on-b");
  });

  it("leaves a sub-page alone", () => {
    expect(shortShareUrl(`${nom}/voices`, "a-on-b", "nomination")).toBe(`${nom}/voices`);
  });

  it("only rewrites the kind it was asked about", () => {
    expect(shortShareUrl(nom, "a-on-b", "podcast")).toBe(nom);
    expect(shortShareUrl("https://dlogos.xyz/podcasts/jre", "jre", "podcast")).toBe("https://dlogos.xyz/d/jre");
    expect(shortShareUrl("https://dlogos.xyz/profiles/saylor", "saylor", "speaker")).toBe("https://dlogos.xyz/d/saylor");
  });

  it("keeps the caller's origin (testnet links stay on testnet)", () => {
    expect(shortShareUrl("https://testnet.dlogos.xyz/podcasts/p/guests/g", "g-on-p", "nomination")).toBe(
      "https://testnet.dlogos.xyz/d/g-on-p",
    );
  });

  it("leaves a relative or unparseable URL alone", () => {
    expect(shortShareUrl("/podcasts/p/guests/g", "g-on-p", "nomination")).toBe("/podcasts/p/guests/g");
  });
});
