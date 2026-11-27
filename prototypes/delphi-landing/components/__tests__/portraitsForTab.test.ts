/**
 * The Speakers and Podcasters tabs rotate their portrait every 1.5s. The
 * rotation MECHANISM is the page's shared useRotator; what needs pinning is the
 * pool it rotates through, and one honesty rule in particular:
 *
 * the Speakers footnote is a claim about the face on screen, so it may state a
 * nomination count only for the person actually showing.
 */
import { portraitsForTab, SPEAKER_FACES } from "../UseCasesSection";
import type { Nominee, WallShow } from "../data";

const FALLBACK = { src: "/images/landing/fans-community.webp", alt: "Fans" };

const nominee = (over: Partial<Nominee>): Nominee => ({
  handle: "a",
  slug: null,
  name: "A Person",
  shortName: "A",
  imageUrl: "https://example.com/a.jpg",
  votes: 10,
  showId: "show-1",
  showName: "A Show",
  showSlug: "a-show",
  showImageUrl: "https://example.com/show.jpg",
  href: "/podcasts/a-show/guests/a",
  ...over,
});

const show = (over: Partial<WallShow>): WallShow => ({
  name: "A Show",
  slug: "a-show",
  imageUrl: "https://example.com/show.jpg",
  nominations: 3,
  votes: 30,
  ...over,
});

describe("portraitsForTab", () => {
  it("keeps Fans on a single frame", () => {
    expect(portraitsForTab("Fans", [nominee({})], [show({})], FALLBACK)).toEqual([FALLBACK]);
  });

  it("rotates Speakers through the curated well-known faces", () => {
    const portraits = portraitsForTab("Speakers", [], [], FALLBACK);
    expect(portraits.map((p) => p.alt)).toEqual(SPEAKER_FACES.map((f) => f.name));
    expect(portraits.every((p) => p.src.startsWith("/faces/"))).toBe(true);
  });

  it("states a nomination count only for a face the data actually carries", () => {
    const [first, second] = SPEAKER_FACES;
    const portraits = portraitsForTab(
      "Speakers",
      [
        nominee({ handle: "x", name: first.name, showName: "One" }),
        nominee({ handle: "x", name: first.name, showName: "Two" }),
        // A nominee who is not one of the faces never lends a count to one.
        nominee({ handle: "z", name: "Somebody Else", showName: "Three" }),
      ],
      [],
      FALLBACK,
    );
    expect(portraits[0].footnote).toBe(`2 shows have open nominations for ${first.name}.`);
    expect(portraits[1].footnote).not.toContain(second.name);
    expect(portraits.every((p) => !p.footnote?.includes("Somebody Else"))).toBe(true);
  });

  it("gives Podcasters real shows, and no per-portrait footnote", () => {
    const portraits = portraitsForTab(
      "Podcasters",
      [],
      [show({ name: "One", slug: "one" }), show({ name: "Two", slug: "two" })],
      FALLBACK,
    );
    expect(portraits.map((p) => p.alt)).toEqual(["One show artwork", "Two show artwork"]);
    // The podcasters footnote is a platform-wide fact, not a claim about the
    // plate on screen, so it must NOT travel with the portrait.
    expect(portraits.every((p) => p.footnote === undefined)).toBe(true);
  });

  it("falls back to the static portrait rather than rendering an empty frame", () => {
    expect(portraitsForTab("Podcasters", [], [], FALLBACK)).toEqual([FALLBACK]);
  });
});
