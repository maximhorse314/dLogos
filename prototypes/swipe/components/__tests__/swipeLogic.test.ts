// The vote chokepoint builds the browser Supabase client at import; nothing here sends a vote.
jest.mock("@/lib/nomination/postNominationSignature", () => ({ postNominationSignature: jest.fn() }));

import { voteTarget } from "@/prototypes/spin/components/spinVote";
import {
  DEFAULT_FILTER,
  domainOptions,
  hasVoted,
  isMilestone,
  goalStep,
  largestAvatar,
  orderDeck,
  releaseDirection,
  reshuffle,
  rotateSeq,
  shownCount,
  statusKey,
  statusRequest,
  toLanding,
  unrotateSeq,
  withImages,
} from "../swipeLogic";
import type { SwipeRoom } from "../types";

function room(over: Partial<SwipeRoom> & { id: string }): SwipeRoom {
  const [podcastId, nomineeSlug] = over.id.split(":");
  return {
    podcastId,
    podcastSlug: `${podcastId}-slug`,
    show: `Show ${podcastId}`,
    showImage: "/api/v2/image-proxy?url=show",
    showImageRaw: `https://cdn.example/${podcastId}.jpg`,
    guest: `Guest ${nomineeSlug}`,
    guestImage: "/api/v2/image-proxy?url=guest",
    guestImageRaw: `https://pbs.twimg.com/profile_images/1/${nomineeSlug}_400x400.jpg`,
    nomineeSlug,
    nomineeProfileId: `profile-${nomineeSlug}`,
    xHandle: nomineeSlug,
    votes: 10,
    votes7d: 0,
    domains: [],
    href: `/podcasts/${podcastId}-slug/guests/${nomineeSlug}`,
    fresh: false,
    ...over,
  };
}

const none = { skipped: new Set<string>(), voted: new Set<string>() };

describe("orderDeck", () => {
  const rooms = [
    room({ id: "p1:a", votes: 900 }),
    room({ id: "p1:b", votes: 40, votes7d: 3 }),
    room({ id: "p2:c", votes: 300 }),
    room({ id: "p2:d", votes: 200 }),
    room({ id: "p3:e", votes: 100 }),
    room({ id: "p3:f", votes: 2, fresh: true }),
    room({ id: "p4:g", votes: 1, fresh: true, votes7d: 1 }),
  ];

  it("for you: this week's movers first, then the most-backed, with a newer one every fourth card", () => {
    expect(orderDeck(rooms, DEFAULT_FILTER, none)).toEqual(["p1:b", "p4:g", "p1:a", "p2:c", "p2:d", "p3:f", "p3:e"]);
  });

  it("most votes: plain count order", () => {
    expect(orderDeck(rooms, { sort: "top", domain: null }, none).slice(0, 3)).toEqual(["p1:a", "p2:c", "p2:d"]);
  });

  it("newest: the fresh nominations in the order they were read, then the rest by votes", () => {
    expect(orderDeck(rooms, { sort: "new", domain: null }, none).slice(0, 3)).toEqual(["p3:f", "p4:g", "p1:a"]);
  });

  it("puts rooms skipped on this device at the back, keeping their order", () => {
    const skipped = new Set(["p1:b", "p1:a"]);
    const out = orderDeck(rooms, DEFAULT_FILTER, { skipped, voted: new Set() });
    expect(out.slice(-2)).toEqual(["p1:b", "p1:a"]);
    expect(out).toHaveLength(rooms.length);
  });

  it("leaves out rooms voted in an earlier visit", () => {
    expect(orderDeck(rooms, DEFAULT_FILTER, { skipped: new Set(), voted: new Set(["p2:c"]) })).not.toContain("p2:c");
  });

  it("narrows to a category domain", () => {
    const tagged = [room({ id: "x:1", domains: ["Tech"] }), room({ id: "x:2", domains: ["Health"] })];
    expect(orderDeck(tagged, { sort: "top", domain: "Tech" }, none)).toEqual(["x:1"]);
  });
});

describe("domainOptions", () => {
  it("offers a domain only when two rooms share it, busiest first", () => {
    const rooms = [
      room({ id: "a:1", domains: ["Tech", "Health"] }),
      room({ id: "a:2", domains: ["Tech"] }),
      room({ id: "a:3", domains: ["Health", "Tech"] }),
      room({ id: "a:4", domains: ["Sport"] }),
    ];
    expect(domainOptions(rooms)).toEqual([
      { domain: "Tech", rooms: 3 },
      { domain: "Health", rooms: 2 },
    ]);
  });
});

describe("the next goal and the milestone ladder", () => {
  it("reaches for the nomination page's goal, so the bar reads nearly full", () => {
    expect(goalStep(22)).toEqual({ goal: 25, toGo: 3, progress: 0.88 });
    expect(goalStep(42)).toEqual({ goal: 50, toGo: 8, progress: 0.84 });
    expect(goalStep(0)).toEqual({ goal: 10, toGo: 10, progress: 0 });
  });

  it("always has a goal, however many votes a room has", () => {
    expect(goalStep(10_000).goal).toBeGreaterThan(10_000);
  });

  it("celebrates only a voter number that IS a rung", () => {
    expect(isMilestone(50)).toBe(true);
    expect(isMilestone(51)).toBe(false);
    expect(isMilestone(null)).toBe(false);
  });
});

describe("counts and votes", () => {
  it("shows the fan's voter number once it passes the room's count", () => {
    const r = room({ id: "p:q", votes: 41 });
    expect(shownCount(r, undefined)).toBe(41);
    expect(shownCount(r, { status: "saved", voterNumber: 42, comment: "" })).toBe(42);
  });

  it("does not treat a failed vote or one waiting on sign-in as voted", () => {
    expect(hasVoted({ status: "pending", voterNumber: 1, comment: "" })).toBe(true);
    expect(hasVoted({ status: "prior", voterNumber: null, comment: "" })).toBe(true);
    expect(hasVoted({ status: "failed", voterNumber: 1, comment: "" })).toBe(false);
    expect(hasVoted({ status: "needs-auth", voterNumber: 1, comment: "" })).toBe(false);
    expect(hasVoted(undefined)).toBe(false);
  });
});

describe("largestAvatar", () => {
  it("swaps X's small avatar sizes for the 400px one", () => {
    expect(largestAvatar("https://pbs.twimg.com/profile_images/1/abc_normal.jpg")).toBe("https://pbs.twimg.com/profile_images/1/abc_400x400.jpg");
    expect(largestAvatar("https://pbs.twimg.com/profile_images/1/abc_bigger.png")).toBe("https://pbs.twimg.com/profile_images/1/abc_400x400.png");
  });

  it("leaves originals and other hosts alone", () => {
    expect(largestAvatar("https://pbs.twimg.com/profile_images/1/abc.jpg")).toBe("https://pbs.twimg.com/profile_images/1/abc.jpg");
    expect(largestAvatar("https://cdn.example/a_normal.jpg")).toBe("https://cdn.example/a_normal.jpg");
    expect(largestAvatar(null)).toBeNull();
  });
});

describe("toLanding: the bridge into Spin's vote and share code", () => {
  const r = room({ id: "pod-1:ada-lovelace", votes: 77 });

  it("hands the vote target both SOURCE images, or the vote mints an initials share card (BLD-2494)", () => {
    const target = voteTarget(toLanding(r));
    expect(target).not.toBeNull();
    expect(target!.podcast.image_url).toBe(r.showImageRaw);
    expect(target!.speaker.image_url).toBe(r.guestImageRaw);
    expect(target!.podcast.id).toBe("pod-1");
    expect(target!.speaker.slug).toBe("ada-lovelace");
  });

  it("is an uncharted pairing with its real count, so the share deck never draws a pitch card it has no words for", () => {
    const landing = toLanding(r);
    expect(landing.card.verdict).toBe("uncharted");
    expect(landing.card.existing).toEqual({ votes: 77, href: r.href });
  });
});

describe("the already-voted batch read", () => {
  it("asks by profile id first, and reads the answer under the same key", () => {
    const r = room({ id: "p:s" });
    expect(statusRequest(r)).toEqual({ podcast_id: "p", nominee_profile_id: "profile-s" });
    expect(statusKey(r)).toBe("p:profile-s");
  });

  it("cannot ask about a room without a profile id (never by handle)", () => {
    const t = room({ id: "p:t", nomineeProfileId: null, xHandle: "Tee" });
    expect(statusRequest(t)).toBeNull();
    expect(statusKey(t)).toBeNull();

    const u = room({ id: "p:u", nomineeProfileId: null, xHandle: "" });
    expect(statusRequest(u)).toBeNull();
    expect(statusKey(u)).toBeNull();
  });
});

describe("withImages: what the page does not ship", () => {
  const data = {
    id: "pod-9:grace-hopper",
    podcastId: "pod-9",
    podcastSlug: "the-show",
    show: "The Show",
    showImageRaw: null,
    guest: "Grace Hopper",
    guestImageRaw: "https://pbs.twimg.com/profile_images/9/gh_400x400.jpg",
    nomineeSlug: "grace-hopper",
    nomineeProfileId: null,
    xHandle: "",
    votes: 5,
    votes7d: 0,
    domains: [],
    fresh: false,
  };

  it("resizes an outside image through the optimizer, and derives the page link from the two slugs", () => {
    const room = withImages(data);
    expect(room.guestImage).toBe(`/_next/image?url=${encodeURIComponent(data.guestImageRaw!)}&w=828&q=75`);
    expect(room.href).toBe("/podcasts/the-show/guests/grace-hopper");
  });

  it("leaves a missing image missing, so the card falls back to initials", () => {
    expect(withImages(data).showImage).toBeNull();
  });
});

describe("reshuffle", () => {
  const seq = ["a", "b", "c", "d", "e", "f"];
  // A fixed sequence, so the deal is reproducible.
  const rng = () => 0.37;

  it("puts the landing next, leaves what is behind alone, and deals the rest again", () => {
    const out = reshuffle(seq, 2, "e", rng);
    expect(out.slice(0, 2)).toEqual(["a", "b"]);
    expect(out[2]).toBe("e");
    expect(out.slice(3).sort()).toEqual(["c", "d", "f"]);
  });

  it("never loses or repeats a card, the one that was on top included", () => {
    const out = reshuffle(seq, 1, "f", Math.random);
    expect([...out].sort()).toEqual([...seq].sort());
    expect(out).toContain("b");
  });
});

describe("a page's deck turning on its own", () => {
  const seq = ["a", "b", "c", "d"];

  it("moves the top card to the back of what is ahead", () => {
    expect(rotateSeq(seq, 1, "b")).toEqual(["a", "c", "d", "b"]);
  });

  it("takes a turn back exactly", () => {
    expect(unrotateSeq(rotateSeq(seq, 1, "b"), 1, "b")).toEqual(seq);
  });

  it("never moves a card already decided, or one already last", () => {
    expect(rotateSeq(seq, 1, "a")).toBe(seq);
    expect(rotateSeq(seq, 1, "d")).toBe(seq);
    expect(unrotateSeq(seq, 1, "a")).toBe(seq);
    expect(unrotateSeq(seq, 1, "gone")).toBe(seq);
  });
});

describe("a released drag", () => {
  it("throws past the line either way", () => {
    expect(releaseDirection(120, 0)).toBe("right");
    expect(releaseDirection(-120, 0)).toBe("left");
  });

  it("throws on a fast flick toward the side the card is already on", () => {
    expect(releaseDirection(60, 900)).toBe("right");
    expect(releaseDirection(-60, -900)).toBe("left");
  });

  it("springs back from a drag pulled back fast, out and straight back, whichever side it went", () => {
    // Out 100px to the skip side and straight back: the speed points right, the card sits near the start.
    expect(releaseDirection(-4, 1400)).toBeNull();
    expect(releaseDirection(4, -1400)).toBeNull();
    // Pulled back toward the start, not yet across it.
    expect(releaseDirection(50, -900)).toBeNull();
    expect(releaseDirection(-60, 900)).toBeNull();
    // Still past the line but coming back fast.
    expect(releaseDirection(150, -900)).toBeNull();
    expect(releaseDirection(-150, 900)).toBeNull();
  });

  it("springs back from a short or slow drag", () => {
    expect(releaseDirection(90, 100)).toBeNull();
    expect(releaseDirection(30, 900)).toBeNull();
    expect(releaseDirection(-30, -900)).toBeNull();
  });
});

describe("a new pairing (fill room) as a vote landing", () => {
  it("carries no existing nomination, so the vote creates it", () => {
    const { toLanding } = jest.requireActual("../swipeLogic") as typeof import("../swipeLogic");
    const base = {
      id: "p:s", podcastId: "p", podcastSlug: "pod", show: "Show", showImage: null, showImageRaw: null,
      guest: "Guest", guestImage: null, guestImageRaw: null, nomineeSlug: "s", nomineeProfileId: null, xHandle: "",
      votes: 0, votes7d: 0, domains: [], href: "/podcasts/pod/guests/s", fresh: false,
    };
    expect(toLanding({ ...base, fill: true }).card.existing).toBeNull();
    expect(toLanding(base).card.existing).toEqual({ votes: 0, href: "/podcasts/pod/guests/s" });
  });
});
