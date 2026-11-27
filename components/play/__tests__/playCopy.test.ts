import { looksLikePersonName, podcastSpinCopy, podcastSwipeCopy, speakerSpinCopy, speakerSwipeCopy } from "../playCopy";

describe("looksLikePersonName", () => {
  it.each([
    ["Joe Rogan", true],
    ["Lex Fridman", true],
    ["Mary-Kate O'Neil", true],
    ["substack.com", false],
    ["lexfridman.com", false],
    ["NPR", false],
    ["Barstool Sports Network", false],
    ["The Daily", false],
    ["Crooked Media", false],
    ["", false],
    [null, false],
  ])("%s -> %s", (value, expected) => {
    expect(looksLikePersonName(value)).toBe(expected);
  });
});

describe("the modules' lines", () => {
  it("asks about the host by name only when the host is a person", () => {
    expect(podcastSpinCopy({ name: "The Joe Rogan Experience", host: "Joe Rogan" }).title).toBe("Who should Joe Rogan talk to next?");
    expect(podcastSpinCopy({ name: "Lex Fridman Podcast", host: "lexfridman.com" }).title).toBe("Who should Lex Fridman Podcast book next?");
  });

  it("names the person on a speaker page", () => {
    expect(speakerSpinCopy("Michael Saylor").title).toBe("Which show should Michael Saylor go on next?");
    expect(speakerSwipeCopy("Michael Saylor").title).toBe("Match Michael with the perfect show");
  });

  it("frames a podcast page's Swipe as the same match, from the show's side", () => {
    expect(podcastSwipeCopy("The Daily").title).toBe("Match The Daily with the perfect guest");
  });

  it("keeps the house register on every line: no exclamation marks, no em dashes", () => {
    const lines = [
      podcastSpinCopy({ name: "The Joe Rogan Experience", host: "Joe Rogan" }),
      speakerSpinCopy("Michael Saylor"),
      podcastSwipeCopy("The Joe Rogan Experience"),
      speakerSwipeCopy("Michael Saylor"),
    ].flatMap((c) => [c.title, c.subtitle]);
    for (const line of lines) {
      expect(line).not.toMatch(/[!—]/);
    }
  });
});
