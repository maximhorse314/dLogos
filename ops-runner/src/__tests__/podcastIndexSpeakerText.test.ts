// ops-runner/src/__tests__/podcastIndexSpeakerText.test.ts
import {
  creditedIn,
  evidenceNamesPerson,
  extractDlogosSlugs,
  extractXHandles,
  firstNameTokenIn,
  isJunkName,
  metadataNames,
  nameNorm,
  nameTokens,
  squash,
} from "../podcastIndex/speakers/text";

describe("nameNorm", () => {
  it("folds accents and case and drops honorifics and suffixes", () => {
    expect(nameNorm("  Dr. José  Ortega-Díaz Jr. ")).toBe("jose ortega-diaz");
    expect(nameNorm("Mr Joe")).toBe("joe");
  });
  it("keeps a single word even when it looks like an honorific", () => {
    expect(nameNorm("Sir")).toBe("sir");
  });
  it("splits into tokens", () => {
    expect(nameTokens("Jane Q. Doe")).toEqual(["jane", "q", "doe"]);
  });
});

describe("isJunkName", () => {
  it.each(["Speaker 1", "Host", "the guest", "Co-host", "@joe", "Jo", "Caller 2"])("%s is not a name", (n) =>
    expect(isJunkName(n)).toBe(true),
  );
  it.each(["Joe Rogan", "Jamie", "Ana de Armas"])("%s is a name", (n) => expect(isJunkName(n)).toBe(false));
});

describe("evidenceNamesPerson", () => {
  const hay = ` ${squash("Welcome back. I'm here with Dan McClellan, a scholar of the Bible. Dan, thanks for coming.")} `;
  it("accepts a verbatim quote that names the person", () =>
    expect(evidenceNamesPerson("I'm here with Dan McClellan", "Dan McClellan", hay)).toBe(true));
  it("ignores punctuation and case", () =>
    expect(evidenceNamesPerson("i'm HERE with dan mcclellan!", "Dan McClellan", hay)).toBe(true));
  it("rejects a quote that is not in the text", () =>
    expect(evidenceNamesPerson("I'm here with Bart Ehrman", "Bart Ehrman", hay)).toBe(false));
  it("rejects a real quote that does not name the person", () =>
    expect(evidenceNamesPerson("a scholar of the Bible", "Dan McClellan", hay)).toBe(false));
  it("rejects a quote too short to prove anything", () =>
    expect(evidenceNamesPerson("Dan", "Dan McClellan", hay)).toBe(false));
});

describe("creditedIn", () => {
  it("finds a full name as whole words", () => expect(creditedIn("Dan McClellan", "#2562 - Dan McClellan")).toBe(true));
  it("does not match a prefix of another word", () => expect(creditedIn("Dan Mc", "#2562 - Dan McClellan")).toBe(false));
  it("never credits a single token", () => expect(creditedIn("Dan", "Dan McClellan")).toBe(false));
});

describe("firstNameTokenIn", () => {
  it("returns the token of the name the quote actually uses", () =>
    expect(firstNameTokenIn("Jamie, pull that up", "Jamie Vernon")).toBe("jamie"));
  it("is null when the quote uses no token of the name", () =>
    expect(firstNameTokenIn("pull that up", "Jamie Vernon")).toBeNull());
});

describe("show notes", () => {
  it("extracts X handles from links and mentions, not from emails or app paths", () => {
    expect(
      extractXHandles("Follow @DanMcClellan and https://x.com/joerogan/status/1 or twitter.com/Intent; mail joe@example.com; dropbox.com/s/abc").sort(),
    ).toEqual(["danmcclellan", "joerogan"]);
  });
  it("extracts dlogos profile slugs and skips app paths", () => {
    expect(extractDlogosSlugs("Vote at https://dlogos.xyz/profiles/dan-mcclellan-1a2b and dlogos.xyz/podcasts/jre")).toEqual([
      "dan-mcclellan-1a2b",
    ]);
  });
});

describe("metadataNames", () => {
  it("returns names from the title and description, deduped", () =>
    expect(metadataNames("#2562 - Dan McClellan", "Dan McClellan is a scholar. With Joe Rogan.")).toEqual([
      "Dan McClellan",
      "Joe Rogan",
    ]));
});
