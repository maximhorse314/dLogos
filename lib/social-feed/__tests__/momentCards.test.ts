import { momentCards, MOMENT_CARD_KIND } from "../momentCards";
import type { NominationContext } from "../nominationContext";
import { candidateAvailability } from "@/lib/share-templates/shared/availability";

const ctx: NominationContext = {
  podcastSlug: "jre",
  xHandle: "saylor",
  guestName: "Michael Saylor",
  podcastName: "The Joe Rogan Experience",
  guestImageUrl: "/api/v2/image-proxy?url=https%3A%2F%2Fx%2Fs.jpg",
  podcastImageUrl: null,
  voteCount: 333,
};

describe("momentCards", () => {
  it("puts each moment type's own card first", () => {
    for (const [type, kind] of Object.entries(MOMENT_CARD_KIND)) {
      expect(momentCards(type as keyof typeof MOMENT_CARD_KIND, {}, ctx)[0].kind).toBe(kind);
    }
  });

  it("follows with the campaign cards and never lists a kind twice", () => {
    const kinds = momentCards("milestone", { current_count: 400 }, ctx).map((c) => c.kind);
    expect(kinds).toEqual(["nomination-milestone", "nomination-default", "nomination-invitation"]);
    expect(momentCards("catalyst", { name: "Lyn Alden" }, ctx).map((c) => c.kind)).toEqual([
      "nomination-catalyst",
      "nomination-default",
      "nomination-milestone",
      "nomination-invitation",
    ]);
  });

  it("offers only the campaign cards in freeform", () => {
    expect(momentCards(null, {}, ctx).map((c) => c.kind)).toEqual(["nomination-default", "nomination-milestone", "nomination-invitation"]);
  });

  it("draws the milestone from the moment's own count, else the campaign's", () => {
    const withCount = momentCards("milestone", { current_count: 400 }, ctx)[0];
    const without = momentCards("milestone", {}, ctx)[0];
    expect(withCount.kind === "nomination-milestone" && withCount.data.votes).toBe(400);
    expect(without.kind === "nomination-milestone" && without.data.votes).toBe(333);
  });

  it("carries the moment's facts into the card", () => {
    const voices = momentCards("comment", { comment: " Get him on. ", signer_name: "Ada" }, ctx)[0];
    expect(voices).toMatchObject({ kind: "nomination-voices", data: { quotes: [{ text: "Get him on.", name: "Ada", role: "fan" }] } });
    const catalyst = momentCards("catalyst", { name: "Lyn Alden", descriptor: "Macro analyst" }, ctx)[0];
    expect(catalyst).toMatchObject({ kind: "nomination-catalyst", data: { catalyst: { name: "Lyn Alden" }, descriptor: "Macro analyst" } });
    const generic = momentCards("generic", { headline: "Big week", body: "" }, ctx)[0];
    expect(generic).toMatchObject({ kind: "nomination-generic", data: { headline: "Big week", body: null } });
  });

  it("returns a card with a missing fact as withheld, never invented", () => {
    const voices = momentCards("comment", {}, ctx)[0];
    expect(voices.kind === "nomination-voices" && voices.data.quotes).toEqual([]);
    expect(candidateAvailability(voices).available).toBe(false);
    const catalyst = momentCards("catalyst", {}, ctx)[0];
    expect(catalyst.kind === "nomination-catalyst" && catalyst.data.catalyst).toBeNull();
  });

  it("carries the pair on every card", () => {
    for (const card of momentCards("video", { thumbnail_url: "https://image.mux.com/x/thumbnail.jpg" }, ctx)) {
      expect(card.data).toMatchObject({ guest: { name: "Michael Saylor" }, podcast: { name: "The Joe Rogan Experience" } });
    }
  });
});
