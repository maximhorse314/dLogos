/**
 * The rally step's share destination (review item 18b: "Copy URL is just the
 * website link, not the nomination link").
 *
 * Every share action on the step — Share on X, copy, native, message,
 * WhatsApp, Facebook, Instagram — goes through ONE useShare binding whose url
 * comes from nominationShareUrl, so these tests pin the destination for all
 * of them at once.
 */
import { nominationShareUrl } from "../shareUrl";

const ORIGIN = "https://dlogos.xyz";

describe("nominationShareUrl", () => {
  it("prefers the payoff's own href when the nomination existed before the vote", () => {
    expect(
      nominationShareUrl(
        { href: "/podcasts/the-joe-rogan-experience/guests/saylor" },
        { slug: "michael-saylor", handle: "saylor" },
        { slug: "the-joe-rogan-experience" },
        ORIGIN,
      ),
    ).toBe(`${ORIGIN}/podcasts/the-joe-rogan-experience/guests/saylor`);
  });

  it("builds the nomination page from the pair when href is null (the vote has committed by rally)", () => {
    expect(
      nominationShareUrl(
        { href: null },
        { slug: "naval-ravikant", handle: "naval" },
        { slug: "lex-fridman-podcast" },
        ORIGIN,
      ),
    ).toBe(`${ORIGIN}/podcasts/lex-fridman-podcast/guests/naval-ravikant`);
  });

  it("falls back to the handle for a speaker with no slug", () => {
    expect(
      nominationShareUrl(
        { href: null },
        { slug: null, handle: "naval" },
        { slug: "lex-fridman-podcast" },
        ORIGIN,
      ),
    ).toBe(`${ORIGIN}/podcasts/lex-fridman-podcast/guests/naval`);
  });

  it("uses the slug for an X-less speaker (no handle at all)", () => {
    expect(
      nominationShareUrl(
        { href: null },
        { slug: "omar-suleiman", handle: null },
        { slug: "the-joe-rogan-experience" },
        ORIGIN,
      ),
    ).toBe(`${ORIGIN}/podcasts/the-joe-rogan-experience/guests/omar-suleiman`);
  });

  it("falls back to the origin only for an unresolvable web pick with neither slug nor handle", () => {
    expect(
      nominationShareUrl(
        { href: null },
        { slug: null, handle: null },
        { slug: "the-joe-rogan-experience" },
        ORIGIN,
      ),
    ).toBe(ORIGIN);
  });

  it("never emits a doubled slash between origin and path", () => {
    const url = nominationShareUrl(
      { href: null },
      { slug: "naval-ravikant", handle: null },
      { slug: "lex-fridman-podcast" },
      ORIGIN,
    );
    expect(url.replace("https://", "")).not.toContain("//");
  });
});
