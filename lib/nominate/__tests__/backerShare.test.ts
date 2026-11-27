import { withCardParam } from "../backerShare";
import { slideImage, slideRequest, type ShareSlide } from "../shareCard";

/**
 * The rally deck's slides as registry images: every card but an uploaded one is drawn by the
 * SERVER at a deterministic address; a fan's own card is keyed by their profile slug, so it is
 * asked for only with one. The link carries a card's `?t=` only once its image exists.
 */

const pledgeSlide: ShareSlide = { id: "pledge-cause", label: "Pledged, your cause", kind: "pledge", template: "cause", withAmount: true };
const quietPledge: ShareSlide = { ...pledgeSlide, withAmount: false };
const boostSlide: ShareSlide = { id: "boost", label: "Boosted", kind: "backer", backer: "boost", withAmount: true };
const toneSlide: ShareSlide = { id: "tone-rally", label: "Rally", kind: "tone", tone: "rally" };
const voterSlide: ShareSlide = { id: "voter", label: "Voter #13", kind: "voter", voterNumber: 13 };
const customSlide: ShareSlide = { id: "custom-3", label: "Card 3", kind: "custom", slot: 3, imageUrl: "https://x/c3.jpg" };
const ref = { page: "nomination" as const, ids: { podcast: "jre", person: "carmack" } };

describe("each slide is a registry image", () => {
  it("maps tones, the fan's own cards and the amount choice to their entries", () => {
    expect(slideImage(toneSlide)).toBe("nomination.rally");
    expect(slideImage(voterSlide)).toBe("nomination.voter");
    expect(slideImage(pledgeSlide)).toBe("nomination.pledge-cause");
    expect(slideImage(quietPledge)).toBe("nomination.pledge-cause-quiet");
    expect(slideImage(boostSlide)).toBe("nomination.boost");
    expect(slideImage({ ...boostSlide, withAmount: false })).toBe("nomination.boost-quiet");
    expect(slideImage(customSlide)).toBeNull();
  });

});

describe("what the deck asks the server for", () => {
  it("asks for a tone by the page alone", () => {
    expect(slideRequest(toneSlide, ref, null, "dark")).toEqual({ ref, image: "nomination.rally", theme: "dark" });
  });

  it("asks for a fan's card by their profile slug", () => {
    expect(slideRequest(pledgeSlide, ref, " Maya-Chen-d3b000 ", "light")).toEqual({ ref, image: "nomination.pledge-cause", theme: "light", fan: "maya-chen-d3b000" });
    // The fan's light/dark switch reaches the pledge cards: each has a dark twin.
    expect(slideRequest(pledgeSlide, ref, "maya-chen-d3b000", "dark")).toEqual({ ref, image: "nomination.pledge-cause", theme: "dark", fan: "maya-chen-d3b000" });
  });

  it("asks for nothing it cannot name: no slug (or a handle), no page, an uploaded card, a look the entry lacks", () => {
    expect(slideRequest(pledgeSlide, ref, null, "light")).toBeNull();
    expect(slideRequest(pledgeSlide, ref, "  ", "light")).toBeNull();
    expect(slideRequest(pledgeSlide, ref, "@mayabuilds", "light")).toBeNull();
    expect(slideRequest(toneSlide, null, "maya-chen", "light")).toBeNull();
    expect(slideRequest(customSlide, ref, "maya-chen", "light")).toBeNull();
    expect(slideRequest(voterSlide, ref, "maya-chen", "dark")).toBeNull();
  });
});

describe("the link the fan posts", () => {
  const base = "https://dlogos.xyz/podcasts/dwarkesh/guests/demis-hassabis?ref=INV42";

  it("carries the card alongside the referral", () => {
    expect(withCardParam(base, "pledge-inv42")).toBe(`${base}&t=pledge-inv42`);
  });

  it("opens the query when there is none", () => {
    expect(withCardParam("https://dlogos.xyz/x", "pledge-inv42")).toBe(
      "https://dlogos.xyz/x?t=pledge-inv42"
    );
  });

  it("leaves the link alone when there is no card to name", () => {
    expect(withCardParam(base, null)).toBe(base);
    expect(withCardParam("", "pledge-inv42")).toBe("");
  });

  /*
   * NEVER TWICE. The page reads one `?t=`, and a link carrying two would unfurl
   * as whichever its parser happened to pick — the fan's card or a stale one,
   * with nothing on screen to say which.
   */
  it("never appends a second card param", () => {
    const once = withCardParam(base, "pledge-inv42");
    expect(withCardParam(once, "pledge-other")).toBe(once);
  });
});
