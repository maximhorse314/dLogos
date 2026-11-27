import { DEFAULT_FILTER, orderDeck, picksFirst } from "../swipeLogic";
import type { SwipeRoom, SwipeRoomData } from "../types";

function data(id: string, over: Partial<SwipeRoomData> = {}): SwipeRoomData {
  const [podcastId, nomineeSlug] = id.split(":");
  return {
    id,
    podcastId,
    podcastSlug: podcastId,
    show: podcastId,
    showImageRaw: null,
    guest: nomineeSlug,
    guestImageRaw: null,
    nomineeSlug,
    nomineeProfileId: nomineeSlug,
    xHandle: nomineeSlug,
    votes: 10,
    votes7d: 0,
    domains: [],
    fresh: false,
    ...over,
  };
}
const room = (id: string, over: Partial<SwipeRoomData> = {}): SwipeRoom => ({ ...data(id, over), showImage: null, guestImage: null, href: `/${id}` });
const none = { skipped: new Set<string>(), voted: new Set<string>() };

describe("picksFirst (onboarding's deck)", () => {
  it("leads with the matched rooms in their ranked order, then the rest of the site's deck, each room once", () => {
    const site = [data("s:a"), data("s:b"), data("s:c")];
    const out = picksFirst([data("p:x"), data("s:b")], site);
    expect(out.map((r) => [r.id, r.pick])).toEqual([
      ["p:x", 0],
      ["s:b", 1],
      ["s:a", undefined],
      ["s:c", undefined],
    ]);
  });

  it("takes the site's copy of a matched room, so its week's votes come along", () => {
    const [first] = picksFirst([data("s:a", { votes7d: 0 })], [data("s:a", { votes7d: 7, fresh: true })]);
    expect(first).toMatchObject({ id: "s:a", votes7d: 7, fresh: true, pick: 0 });
  });

  it("is the site's deck when nothing matched", () => {
    expect(picksFirst([], [data("s:a")]).map((r) => r.id)).toEqual(["s:a"]);
  });
});

describe("orderDeck with matched rooms", () => {
  it("puts matched rooms first in their rank, ahead of this week's busiest", () => {
    const rooms = [room("s:hot", { votes7d: 50, votes: 900 }), room("p:second", { pick: 1 }), room("p:first", { pick: 0, votes: 1 })];
    expect(orderDeck(rooms, DEFAULT_FILTER, none)).toEqual(["p:first", "p:second", "s:hot"]);
  });

  it("still sends matched rooms skipped on this device to the back", () => {
    const rooms = [room("s:a"), room("p:x", { pick: 0 })];
    expect(orderDeck(rooms, DEFAULT_FILTER, { skipped: new Set(["p:x"]), voted: new Set() })).toEqual(["s:a", "p:x"]);
  });

  it("keeps a deck with no matched rooms as before: own nominations, then new pairings", () => {
    const rooms = [room("s:fill", { fill: true, votes: 0 }), room("s:a", { votes: 5 })];
    expect(orderDeck(rooms, DEFAULT_FILTER, none)).toEqual(["s:a", "s:fill"]);
  });
});
