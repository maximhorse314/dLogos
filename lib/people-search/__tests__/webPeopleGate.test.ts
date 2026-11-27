import { hasCloseLocalMatch, localResultMatchText } from "@/lib/people-search/webPeopleGate";

describe("hasCloseLocalMatch", () => {
  // The live case that motivated the relevance gate: fuzzy ES returned six
  // loose matches for "nikol pashinyan", none of which is the person.
  const fuzzyLocals = [
    "nilay patel reckless",
    "Nikki Haley nikkihaley",
    "Niko McCarty. nikomccarty",
    "Nandan Nilekani nandannilekani",
    "Logan Paul loganpaul",
  ];

  it("does NOT match fuzzy same-ish-prefix locals (the pashinyan case)", () => {
    expect(hasCloseLocalMatch("nikol pashinyan", fuzzyLocals)).toBe(false);
  });

  it("matches when the person is genuinely in the locals", () => {
    expect(hasCloseLocalMatch("nikki haley", fuzzyLocals)).toBe(true);
    expect(hasCloseLocalMatch("logan", fuzzyLocals)).toBe(true);
  });

  it("matches partial-prefix typing (query tokens are prefixes)", () => {
    expect(hasCloseLocalMatch("sam alt", ["Sam Altman sama"])).toBe(true);
    expect(hasCloseLocalMatch("nik hal", fuzzyLocals)).toBe(true);
  });

  it("matches by handle, @-insensitive", () => {
    expect(hasCloseLocalMatch("@sama", ["Sam Altman sama"])).toBe(true);
    expect(hasCloseLocalMatch("reckless", fuzzyLocals)).toBe(true);
  });

  it("requires EVERY query token to match", () => {
    expect(hasCloseLocalMatch("nikki pashinyan", fuzzyLocals)).toBe(false);
  });

  it("is false for empty/blank queries and empty/nullish candidates", () => {
    expect(hasCloseLocalMatch("", fuzzyLocals)).toBe(false);
    expect(hasCloseLocalMatch("   ", fuzzyLocals)).toBe(false);
    expect(hasCloseLocalMatch("anyone", [])).toBe(false);
    expect(hasCloseLocalMatch("anyone", [null, undefined, ""])).toBe(false);
  });
});

describe("localResultMatchText", () => {
  it("joins name parts and strips the handle's @", () => {
    expect(
      localResultMatchText({ first_name: "Sam", last_name: "Altman", x_handle: "@sama" }),
    ).toBe("Sam Altman sama");
  });
  it("tolerates missing fields (X-less, single-name rows)", () => {
    expect(localResultMatchText({ first_name: "Cher" })).toBe("Cher");
    expect(localResultMatchText({})).toBe("");
  });
});
