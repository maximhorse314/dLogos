import { initialsOf } from "../browseLogic";

describe("initialsOf", () => {
  it("takes one letter from a one-word name", () => {
    expect(initialsOf("Acquired")).toBe("A");
  });

  it("takes the first letters of the first two words, without a leading The", () => {
    expect(initialsOf("Lex Fridman Podcast")).toBe("LF");
    expect(initialsOf("The Joe Rogan Experience")).toBe("JR");
    expect(initialsOf("  modern   wisdom ")).toBe("MW");
  });

  it("skips symbols, so a word's first letter or digit is its initial", () => {
    expect(initialsOf("#1 Podcast")).toBe("1P");
    expect(initialsOf("99% Invisible")).toBe("9I");
    expect(initialsOf("@lexfridman")).toBe("L");
    expect(initialsOf("Dr. & Mrs. Smith")).toBe("DM");
  });

  it("never makes an emoji an initial, and keeps letters outside the BMP whole", () => {
    expect(initialsOf("🎙️ Daily Show")).toBe("DS");
    expect(initialsOf("Huberman 🧠 Lab")).toBe("HL");
    expect(initialsOf("𝒜da Lovelace")).toBe("𝒜L");
  });

  it("falls back to ? when there is nothing to take", () => {
    expect(initialsOf("")).toBe("?");
    expect(initialsOf("   ")).toBe("?");
    expect(initialsOf("🎙️ 🔥")).toBe("?");
  });
});
