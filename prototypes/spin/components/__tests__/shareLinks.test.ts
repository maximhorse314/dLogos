import { SHARE_FOOTER, SPIN_LINES, composeShareMessage, isTagged, spinLine, toggleTag } from "../flowCopy";
import { cardParam } from "../useSpinCardLink";

/** An 8-char hex content hash (the param the old page accepted). */
const isShareParamHash = (param: string) => /^[0-9a-f]{8}$/i.test(param);

describe("spin share links", () => {
  it("gives every card a stable param the nomination page accepts as its og:image", () => {
    const a = cardParam("ask|dario--conan|x|y");
    expect(a).toBe(cardParam("ask|dario--conan|x|y"));
    expect(a).not.toBe(cardParam("why|dario--conan|x|y"));
    expect(isShareParamHash(a)).toBe(true);
  });

  it("closes the post with a Spin line, the same one for the same pairing", () => {
    expect(SPIN_LINES).toContain(spinLine("a--b"));
    expect(spinLine("a--b")).toBe(spinLine("a--b"));
    const post = composeShareMessage("Book it.", ["dario"], spinLine("a--b"));
    const lines = post.split("\n");
    expect(lines[lines.length - 1]).toBe(spinLine("a--b"));
    expect(lines).toContain(SHARE_FOOTER);
    expect(spinLine("a--b")).toMatch(/dlogos\.xyz\/spin$/);
  });

  it("still tags and untags above the footer when the Spin line is there", () => {
    const post = composeShareMessage("Book it.", [], spinLine("a--b"));
    const tagged = toggleTag(post, "conanobrien");
    expect(isTagged(tagged, "conanobrien")).toBe(true);
    const lines = tagged.split("\n");
    expect(lines.indexOf("@conanobrien")).toBeLessThan(lines.indexOf(SHARE_FOOTER));
    expect(lines[lines.length - 1]).toBe(spinLine("a--b"));
    expect(isTagged(toggleTag(tagged, "conanobrien"), "conanobrien")).toBe(false);
  });
});
