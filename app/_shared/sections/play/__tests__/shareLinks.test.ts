import { SHARE_FOOTER, SPIN_LINES, composeShareMessage, isTagged, spinLine, toggleTag } from "@/lib/spin/flowCopy";
import { spinShows, spinSpeakers } from "@/lib/spin/data";
import { unchartedLanding } from "@/lib/spin/spinLogic";
import { spinDeckSlides } from "../spin/useSpinShareCard";

// ViewerProvider imports the viewer's Server Action module, whose session read awaits `connection()`; jsdom cannot load `next/server`.
jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("@/app/_shared/share/shareImageActions", () => ({ shareImageAction: jest.fn() }));

const base = unchartedLanding(spinSpeakers[0], spinShows[0]);
const landing = { ...base, show: { ...base.show, dlogosSlug: "conan" }, speaker: { ...base.speaker, dlogosSlug: "dario" } };
const ref = { page: "nomination", ids: { podcast: "conan", person: "dario" } };

describe("spin share links", () => {
  it("names every stored card by the nomination's slugs", () => {
    const ask = spinDeckSlides({ landing, votes: null }).find((s) => s.key === "ask");
    expect(ask?.request).toEqual({ ref, image: "nomination.invitation" });
  });

  it("draws the fan's own comment here, keyed by their profile slug only when signed in", () => {
    const signedIn = spinDeckSlides({ landing, votes: 1, comment: "Hours of it.", fanSlug: "maya-chen" })[0];
    expect(signedIn).toMatchObject({ key: "yours", request: { ref, image: "nomination.comment", fan: "maya-chen" } });
    expect(signedIn.preview).toBeDefined();
    const signedOut = spinDeckSlides({ landing, votes: 1, comment: "Hours of it." })[0];
    expect(signedOut.key).toBe("yours");
    expect(signedOut.request).toBeUndefined();
  });

  it("offers no stored card for a pairing with no nomination page", () => {
    const unknown = { ...landing, show: { ...landing.show, dlogosSlug: null } };
    expect(spinDeckSlides({ landing: unknown, votes: 3 })).toEqual([]);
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
