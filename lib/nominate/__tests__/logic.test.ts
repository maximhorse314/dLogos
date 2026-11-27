import type { Show, Speaker } from "../data";
import {
  activeSide,
  filterShows,
  filterSpeakers,
  initialsOf,
  intoColumns,
  isWebSpeaker,
  milestoneProgress,
  nextMilestone,
  payoffFromStatus,
  showCaption,
  sortShowsBy,
  sortSpeakersBy,
  speakerCaption,
  speakerFromWebPerson,
  resolveSeed,
  resolveEntry,
  entryStepFor,
  railFor,
  isStepSubsequence,
  withInviteRef,
} from "../logic";

const speaker = (over: Partial<Speaker> = {}): Speaker => {
  const base: Speaker = {
    key: "michael-saylor",
    slug: "michael-saylor",
    handle: "saylor",
    name: "Michael Saylor",
    shortName: "Michael",
    imageUrl: "https://example.test/saylor.jpg",
    openCount: 1,
    totalVotes: 333,
    ...over,
  };
  // Identity is slug-first, so a fixture that overrides the slug gets a
  // matching key rather than silently keeping the default one.
  return { ...base, key: over.key ?? base.slug ?? base.handle ?? "" };
};

const show = (over: Partial<Show> = {}): Show => {
  const base: Show = {
    key: "the-joe-rogan-experience-684639a4",
    slug: "the-joe-rogan-experience-684639a4",
    id: "00000000-0000-4000-8000-000000000001",
    name: "The Joe Rogan Experience",
    imageUrl: "https://example.test/jre.jpg",
    totals: { nominations: 218, votes: 3100 },
    domains: [],
    ...over,
  };
  return { ...base, key: over.key ?? base.slug };
};

describe("activeSide", () => {
  it("points at the empty side", () => {
    expect(activeSide(null, show(), null)).toBe("speaker");
    expect(activeSide(speaker(), null, null)).toBe("show");
  });

  it("goes quiet once both are filled", () => {
    expect(activeSide(speaker(), show(), null)).toBeNull();
  });

  it("lets an explicit focus win while both are empty", () => {
    expect(activeSide(null, null, "show")).toBe("show");
    expect(activeSide(null, null, null)).toBe("speaker");
  });

  it("ignores a focus on a side that is already filled", () => {
    expect(activeSide(speaker(), null, "speaker")).toBe("show");
  });
});

describe("filtering", () => {
  const people = [
    speaker(),
    speaker({ slug: "aoc", handle: "aoc", name: "Alexandria Ocasio-Cortez" }),
  ];

  it("filters nothing on an empty or blank query", () => {
    expect(filterSpeakers(people, "")).toHaveLength(2);
    expect(filterSpeakers(people, "   ")).toHaveLength(2);
  });

  it("matches name and handle case-insensitively", () => {
    expect(filterSpeakers(people, "MICHAEL")).toHaveLength(1);
    expect(filterSpeakers(people, "aoc")[0].name).toBe("Alexandria Ocasio-Cortez");
  });

  it("matches shows on name", () => {
    const list = [show(), show({ slug: "lex", name: "Lex Fridman Podcast" })];
    expect(filterShows(list, "rogan")).toHaveLength(1);
    expect(filterShows(list, "nothing here")).toHaveLength(0);
  });

  /*
   * The field says "e.g. @naval" and handles are stored bare, so the prefixed
   * form has to work or the placeholder is a promise the filter breaks.
   */
  it("honours the prefixed handle the placeholder asks for", () => {
    const list = [speaker({ slug: "naval", handle: "naval", name: "Naval Ravikant" })];
    expect(filterSpeakers(list, "@naval")).toHaveLength(1);
    expect(filterSpeakers(list, "naval")).toHaveLength(1);
    expect(filterSpeakers(list, "  @NAVAL ")).toHaveLength(1);
  });
});

describe("payoffFromStatus", () => {
  it("states the real count and the vote this fan would cast", () => {
    const p = payoffFromStatus(speaker(), show(), {
      exists: true,
      votes: 333,
      href: "/podcasts/jre/guests/saylor",
    });
    expect(p.kind).toBe("join");
    expect(p.votes).toBe(333);
    expect(p.yourVote).toBe(334);
    expect(p.pill).toContain("334");
    expect(p.line).toContain("333");
    expect(p.href).toBe("/podcasts/jre/guests/saylor");
  });

  it("offers the first-champion line, with no page to link to, when the pairing is new", () => {
    const p = payoffFromStatus(speaker(), show(), { exists: false, votes: 0, href: null });
    expect(p.kind).toBe("first");
    expect(p.votes).toBe(0);
    expect(p.yourVote).toBe(1);
    expect(p.href).toBeNull();
    // Ankit's copy, pinned verbatim (review item 3).
    expect(p.line).toBe("You'll be the first to champion this episode");
  });

  /*
   * THE STATE LIVE DATA FORCED. Against a frozen array "not found" and "not
   * checked" were the same thing. Against an endpoint they are not, and
   * collapsing them would let a pending or failed lookup say "nobody has asked
   * for this one yet" about a nomination that may have thousands of votes.
   */
  it("claims nothing at all while the pairing has not been checked", () => {
    const p = payoffFromStatus(speaker(), show(), null);
    expect(p.kind).toBe("unknown");
    expect(p.votes).toBeNull();
    expect(p.yourVote).toBeNull();
    expect(p.pill).toBeNull();
    expect(p.href).toBeNull();
    // The unknown state must not claim the fan would be first: that is the
    // "first" branch's sentence, and a pending lookup has not earned it.
    expect(p.line).not.toMatch(/first to champion/i);
  });

  it("names the pairing in every state, without a trailing period", () => {
    const headline = "Michael Saylor on The Joe Rogan Experience";
    expect(payoffFromStatus(speaker(), show(), null).headline).toBe(headline);
    expect(payoffFromStatus(speaker(), show(), { exists: false, votes: 0, href: null }).headline).toBe(headline);
  });
});



describe("milestones", () => {
  it("takes the next rung above the count", () => {
    expect(nextMilestone(0)).toBe(100);
    expect(nextMilestone(100)).toBe(500);
    expect(nextMilestone(333)).toBe(500);
  });

  it("stops climbing past the top rung", () => {
    expect(nextMilestone(99999)).toBe(10000);
  });

  it("never reports a real nomination as no progress, and never overflows", () => {
    expect(milestoneProgress(1)).toBeGreaterThanOrEqual(4);
    expect(milestoneProgress(99999)).toBe(100);
    expect(milestoneProgress(250)).toBe(50);
  });
});

describe("rail ordering", () => {
  /*
   * The endpoints rank the page now, so these functions must LEAVE IT ALONE for
   * trending and most. Re-sorting here would rank twelve rows and present that
   * as a ranking of everyone, and over a search it would reorder relevance by a
   * count the search endpoint does not even return.
   */
  it("preserves server order for trending and most", () => {
    const list = [
      speaker({ slug: "b", name: "Bea" }),
      speaker({ slug: "a", name: "Ada" }),
      speaker({ slug: "c", name: "Cyd" }),
    ];
    expect(sortSpeakersBy(list, "trending", []).map((s) => s.name)).toEqual(["Bea", "Ada", "Cyd"]);
    expect(sortSpeakersBy(list, "most", []).map((s) => s.name)).toEqual(["Bea", "Ada", "Cyd"]);
    const shows = [show({ slug: "z", name: "Zed" }), show({ slug: "a", name: "Ada Show" })];
    expect(sortShowsBy(shows, "trending", []).map((w) => w.slug)).toEqual(["z", "a"]);
  });

  it("orders favourites by most recently picked, and shows only those", () => {
    const list = [
      speaker({ slug: "a", name: "Ada" }),
      speaker({ slug: "b", name: "Bea" }),
      speaker({ slug: "c", name: "Cyd" }),
    ];
    // Favourites are keyed on `key`, which is slug-first.
    expect(sortSpeakersBy(list, "favorites", ["a", "c"]).map((s) => s.name)).toEqual(["Cyd", "Ada"]);
  });

  it("returns nothing for favourites before the fan has picked anything", () => {
    expect(sortSpeakersBy([speaker()], "favorites", [])).toEqual([]);
    expect(sortShowsBy([show()], "favorites", [])).toEqual([]);
  });
});

describe("showCaption", () => {
  it("says nothing for a show we have no totals for", () => {
    expect(showCaption(show({ totals: null }))).toBeNull();
  });

  it("agrees with its own count and appends the vote total", () => {
    expect(showCaption(show({ totals: { nominations: 1, votes: 2 } }))).toBe("1 nomination · 2 votes");
    expect(showCaption(show({ totals: { nominations: 218, votes: 3100 } }))).toBe(
      "218 nominations · 3,100 votes"
    );
  });

  it("omits the votes clause when the vote total is unknown", () => {
    expect(showCaption(show({ totals: { nominations: 5, votes: null } }))).toBe("5 nominations");
  });

  it("still shows a known zero vote total", () => {
    expect(showCaption(show({ totals: { nominations: 3, votes: 0 } }))).toBe("3 nominations · 0 votes");
  });

  it("keeps the vote total singular at one", () => {
    expect(showCaption(show({ totals: { nominations: 4, votes: 1 } }))).toBe("4 nominations · 1 vote");
  });
});

describe("speakerCaption", () => {
  it("agrees with its own count and appends the vote total", () => {
    expect(speakerCaption(speaker({ openCount: 1, totalVotes: 340 }))).toBe("1 nomination · 340 votes");
    expect(speakerCaption(speaker({ openCount: 2, totalVotes: 12000 }))).toBe(
      "2 nominations · 12,000 votes"
    );
  });

  /*
   * The bug this exists to stop: a naive `length > 1 ? plural : "1 open"`
   * tells a fan that someone nobody has ever nominated has one nomination
   * open. Web-search results are exactly that case.
   */
  it("says nothing at all for someone with no open nomination", () => {
    expect(speakerCaption(speaker({ openCount: 0 }))).toBeNull();
  });

  /*
   * A count we were never given is null, and it must not become "0 nominations
   * open" either. /api/v2/profiles/search returns identity only, so every
   * searched speaker arrives this way.
   */
  it("says nothing when the count is unknown rather than zero", () => {
    expect(speakerCaption(speaker({ openCount: null }))).toBeNull();
  });

  it("omits the votes clause when the vote total is unknown", () => {
    expect(speakerCaption(speaker({ openCount: 3, totalVotes: null }))).toBe("3 nominations");
  });

  it("still shows a known zero vote total", () => {
    expect(speakerCaption(speaker({ openCount: 2, totalVotes: 0 }))).toBe("2 nominations · 0 votes");
  });

  it("keeps the vote total singular at one", () => {
    expect(speakerCaption(speaker({ openCount: 2, totalVotes: 1 }))).toBe("2 nominations · 1 vote");
  });
});

describe("speakerFromWebPerson", () => {
  const person = {
    person_key: "naval-ravikant",
    name: "Naval Ravikant",
    image_url: "https://example.test/naval.jpg",
  };

  it("claims no demand that does not exist", () => {
    const s = speakerFromWebPerson(person);
    // Known zero, not unknown: a web person has no profile, so no nomination
    // can exist for them. That is what lets the payoff answer without a lookup.
    expect(s.openCount).toBe(0);
    expect(s.totalVotes).toBe(0);
    expect(s.slug).toBeNull();
    expect(s.handle).toBeNull();
    expect(speakerCaption(s)).toBeNull();
  });

  /*
   * The namespace is what keeps the payoff honest. A web key can never collide
   * with a real slug or handle, which is how usePairStatus recognises a web pick
   * and answers WITHOUT a request: someone with no profile in our database can
   * have no nomination, so the card can say "nobody has asked for this yet"
   * without checking, and never sits on "checking" forever.
   */
  it("cannot be mistaken for a real nomination", () => {
    const s = speakerFromWebPerson({ ...person, person_key: "saylor" });
    expect(isWebSpeaker(s)).toBe(true);
    // Namespaced, so it matches no real identifier and carries none itself.
    expect(s.key.startsWith("web:")).toBe(true);
    expect(s.slug).toBeNull();
    expect(s.handle).toBeNull();
    // And the payoff it produces is the first-of-its-kind branch, from a known
    // empty status rather than a guess.
    expect(payoffFromStatus(s, show(), { exists: false, votes: 0, href: null }).kind).toBe("first");
  });

  it("drops an image that is not an http(s) url rather than proxying junk", () => {
    expect(speakerFromWebPerson({ ...person, image_url: "avatar.jpg" }).imageUrl).toBe("");
    expect(speakerFromWebPerson({ ...person, image_url: undefined }).imageUrl).toBe("");
    expect(speakerFromWebPerson(person).imageUrl).toBe("https://example.test/naval.jpg");
  });

  it("carries no handle claim from the search", () => {
    /*
     * A web search's @handle is unverified until Apify runs at creation time
     * (services/webPeopleSearch/verifyX.ts), so nothing derived from one may be
     * rendered as a handle. The namespace lives on `key`, and `handle` is left
     * NULL rather than holding "web:..." — stronger than before, because there
     * is now no value in the handle field for a share card three steps later to
     * print beside a real person's face.
     */
    const s = speakerFromWebPerson(person);
    expect(s.key).toBe("web:naval-ravikant");
    expect(s.handle).toBeNull();
    expect(s.name).toBe("Naval Ravikant");
  });
});


describe("helpers", () => {
  it("splits round robin so neighbouring columns hold different items", () => {
    expect(intoColumns([1, 2, 3, 4, 5], 2)).toEqual([
      [1, 3, 5],
      [2, 4],
    ]);
  });

  it("takes initials by code point, not by charAt", () => {
    expect(initialsOf("Abiy Ahmed Ali")).toBe("AA");
    expect(initialsOf("𝒜da Lovelace")).toBe("𝒜L");
  });

  /*
   * The step-machine clamp test is GONE with `nextStep` / `prevStep`, which the
   * pledge steps retired (the reason is in logic.ts). They walked STEPS adjacency,
   * and with Pledge and Pay in that array adjacency stopped meaning "the next step
   * of this journey" for three of the four entries. Neither had a call site outside
   * this test, and the property that actually governs navigation — every rail is a
   * subsequence of STEPS — is pinned in pledgeLogic.test.ts for every entry.
   */
});

/**
 * Honesty checks on the derived pools. These are the assertions that keep the
 * payoff card truthful as the upstream landing data changes.
 */
/*
 * The "derived pools" block is GONE with the frozen arrays it asserted over
 * (every-person-once, every-pairing-reachable, no-invented-totals). Those were
 * properties of a snapshot; the rails now read endpoints, and the equivalent
 * guarantees live in liveData.test.ts as properties of the MAPPERS.
 */

/**
 * The page is deep-linkable, so a URL can carry either side, both, or a stale
 * id. None of those may throw or invent a pairing.
 */
describe("resolveSeed", () => {
  // Stands in for a page of live results rather than a frozen roster.
  const people = [
    speaker({ slug: "michael-saylor", handle: "saylor", name: "Michael Saylor" }),
    speaker({ slug: "jamie-lee-curtis", handle: null, name: "Jamie Lee Curtis" }),
  ];
  const rooms = [show({ slug: "the-joe-rogan-experience", name: "The Joe Rogan Experience" })];

  it("resolves either side, both, or neither", () => {
    const one = resolveSeed(people, rooms, { speaker: "saylor", show: null });
    expect(one.speaker?.slug).toBe("michael-saylor");
    expect(one.show).toBeNull();

    const other = resolveSeed(people, rooms, { speaker: null, show: "the-joe-rogan-experience" });
    expect(other.speaker).toBeNull();
    expect(other.show?.slug).toBe("the-joe-rogan-experience");

    const both = resolveSeed(people, rooms, {
      speaker: "saylor",
      show: "the-joe-rogan-experience",
    });
    expect(both.speaker && both.show).toBeTruthy();

    expect(resolveSeed(people, rooms, {})).toEqual({ speaker: null, show: null });
  });

  it("tolerates the prefixed handle and the casing a link might carry", () => {
    const seeded = resolveSeed(people, rooms, {
      speaker: "@SAYLOR",
      show: "THE-JOE-ROGAN-EXPERIENCE",
    });
    expect(seeded.speaker?.slug).toBe("michael-saylor");
    expect(seeded.show?.slug).toBe("the-joe-rogan-experience");
  });

  /*
   * Guest URLs are canonical on the slug while older links carry the handle, so
   * a seed matches on key, slug OR handle rather than assuming which it was
   * handed. An X-less speaker has only a slug, and must still be seedable.
   */
  it("matches on the slug as well as the handle", () => {
    expect(resolveSeed(people, rooms, { speaker: "michael-saylor" }).speaker?.slug).toBe("michael-saylor");
    expect(resolveSeed(people, rooms, { speaker: "jamie-lee-curtis" }).speaker?.name).toBe("Jamie Lee Curtis");
  });

  /*
   * A stale link opens that side EMPTY rather than throwing or inventing a
   * placeholder, because empty is what a fan can recover from.
   */
  it("resolves a stale id to null on that side alone", () => {
    const stale = resolveSeed(people, rooms, { speaker: "who-dis", show: "the-joe-rogan-experience" });
    expect(stale.speaker).toBeNull();
    expect(stale.show?.slug).toBe("the-joe-rogan-experience");
  });
});

describe("withInviteRef", () => {
  /*
   * ?ref= is how a share is attributed back to the sharer; the rally entry
   * must carry it or the cutover silently breaks attribution (the old modal
   * threads signature.invite_code the same way).
   */
  it("appends the code with the right separator", () => {
    expect(withInviteRef("https://dlogos.xyz/podcasts/jre/guests/saylor", "abc123")).toBe(
      "https://dlogos.xyz/podcasts/jre/guests/saylor?ref=abc123"
    );
    expect(withInviteRef("https://dlogos.xyz/p?x=1", "abc123")).toBe(
      "https://dlogos.xyz/p?x=1&ref=abc123"
    );
  });

  it("never appends twice, and leaves a code-less link alone", () => {
    expect(withInviteRef("https://dlogos.xyz/p?ref=abc", "xyz")).toBe("https://dlogos.xyz/p?ref=abc");
    expect(withInviteRef("https://dlogos.xyz/p", null)).toBe("https://dlogos.xyz/p");
    expect(withInviteRef("https://dlogos.xyz/p", undefined)).toBe("https://dlogos.xyz/p");
  });

  it("encodes the code so a hostile value cannot smuggle extra params", () => {
    expect(withInviteRef("https://dlogos.xyz/p", "a&b=c")).toBe(
      "https://dlogos.xyz/p?ref=a%26b%3Dc"
    );
  });
});

describe("resolveEntry", () => {
  /*
   * Voice and rally are claims about an EXISTING nomination, so they need the
   * whole pair. An entry that arrives without one degrades to the full journey
   * rather than rendering a locked step about half a pairing.
   */
  it("keeps voice and rally only when the pair survived adaptation", () => {
    const s = speaker();
    const r = show();
    expect(resolveEntry({ kind: "voice" }, s, r)).toEqual({ kind: "voice" });
    expect(resolveEntry({ kind: "rally", inviteCode: "abc" }, s, r)).toEqual({
      kind: "rally",
      inviteCode: "abc",
    });
  });

  it("degrades a pairless voice or rally entry to the full journey", () => {
    expect(resolveEntry({ kind: "voice" }, null, show())).toEqual({ kind: "nominate" });
    expect(resolveEntry({ kind: "rally" }, speaker(), null)).toEqual({ kind: "nominate" });
  });

  it("defaults to the full journey", () => {
    expect(resolveEntry(undefined, null, null)).toEqual({ kind: "nominate" });
    expect(resolveEntry({ kind: "nominate" }, speaker(), show())).toEqual({ kind: "nominate" });
  });

  /*
   * A card's Vote button. Its premise is that the fan already chose by pressing one
   * card, so a pair that did not survive adaptation leaves nothing locked — and a
   * comment box about half a pairing is worse than the picker.
   */
  it("keeps a quick entry only when the pair survived adaptation", () => {
    expect(resolveEntry({ kind: "quick" }, speaker(), show())).toEqual({ kind: "quick" });
  });

  it("degrades a pairless quick entry to the full journey", () => {
    expect(resolveEntry({ kind: "quick" }, null, show())).toEqual({ kind: "nominate" });
    expect(resolveEntry({ kind: "quick" }, speaker(), null)).toEqual({ kind: "nominate" });
  });
});

/**
 * The quick entry's contract, which is the whole of what a card's Vote button
 * gets. Pinned here rather than only in the render suite because these three
 * answers are what the rail, the step machine and the back-navigation guard all
 * read, and a disagreement between them is invisible on screen.
 */
describe("the quick entry (a card's Vote button)", () => {
  it("opens on Comment, because its pair is locked and there is no stage to pick on", () => {
    expect(entryStepFor({ kind: "quick" })).toBe("comment");
  });

  /*
   * The same three the old engage modal charted (vote ✓ · comment · rally). Vote is
   * charted so the rail shows the act that got the fan here; NominateFlow draws it
   * done and refuses to navigate back to it, exactly as it does for a voted entry.
   */
  it("charts Vote, Comment and Rally, and no pledge step", () => {
    expect(railFor({ kind: "quick" })).toEqual(["vote", "comment", "rally"]);
    expect(railFor({ kind: "quick" })).not.toContain("pledge");
  });

  it("charts a rail that is a subsequence of STEPS, like every other entry", () => {
    expect(isStepSubsequence(railFor({ kind: "quick" }))).toBe(true);
  });

  /*
   * The one thing this entry must never be confused with. `voted` inherits a
   * signature and attaches words to it; `quick` has none and writes one. They open on
   * the same step and chart the same rail, so the distinction lives in the KIND, and
   * the kind has to survive resolution or a card vote would silently stop being cast.
   */
  it("stays a quick entry rather than resolving into the already-voted one", () => {
    expect(resolveEntry({ kind: "quick" }, speaker(), show())).not.toEqual({ kind: "voted" });
  });
});
