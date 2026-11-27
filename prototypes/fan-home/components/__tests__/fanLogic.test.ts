import { CAMPAIGNS, SUGGESTIONS, WATCH_EPISODES } from "../data";
import {
  STEP_ORDER,
  TERMINAL_CTA_LABEL,
  buildNextActions,
  campaignGoal,
  campaignStatus,
  cardPrimaryFor,
  engagementTotals,
  formatCount,
  goalCaption,
  isBackedRecommendation,
  nextStep,
  provenSteps,
  selfActivity,
  stepsDone,
  suggestionVotesLabel,
  stepHref,
  visibleSteps,
} from "../fanLogic";
import type { Campaign } from "../types";

const base: Campaign = {
  id: "t",
  guestName: "Test Guest",
  guestImageUrl: null,
  podcastName: "Test Show",
  podcastImageUrl: "https://example.com/a.jpg",
  href: "/podcasts/test/guests/test",
  votes: 500,
  votesKnown: true,
  votesThisWeek: 0,
  votedOn: "Jan 1",
  // Every step done, INCLUDING `pledged`. The base fixture is "this fan has done
  // everything", and P6a made that six things rather than five (U7) -- the ladder
  // grew, so the fixture that means "complete" has to grow with it or
  // `nextStep(base)` stops meaning what the test says it means.
  steps: { voted: true, commented: true, topic: true, shared: true, boosted: true, pledged: true },
  stepsKnown: true,
};

const withSteps = (steps: Partial<Campaign["steps"]>, extra: Partial<Campaign> = {}): Campaign => ({
  ...base,
  ...extra,
  steps: { ...base.steps, ...steps },
});

describe("visibleSteps (the ladder the deployment actually has)", () => {
  // RESTATED, not bent: nextStep and stepsDone now take the pledging gate,
  // because counting a rung nobody can reach is what produced "3 of 6 done" on
  // production beside a CTA pointing at a section the page never renders.
  it("drops `pledged` when the pledging UI is off, keeps the rest in order", () => {
    expect(visibleSteps(false)).toEqual(["voted", "commented", "topic", "shared", "boosted"]);
    expect(visibleSteps(true)).toEqual(STEP_ORDER);
  });

  it("makes six-of-six impossible where pledging is off", () => {
    expect(stepsDone(base, false)).toBe(5);
    expect(stepsDone(base, true)).toBe(6);
    expect(visibleSteps(false)).not.toContain("pledged");
  });
});

describe("nextStep", () => {
  it("offers steps in order — an unvoted campaign asks for the vote before anything else", () => {
    expect(nextStep(withSteps({ voted: false, shared: false }), false)).toBe("voted");
    expect(nextStep(withSteps({ commented: false }), false)).toBe("commented");
    expect(nextStep(base, false)).toBeNull();
  });

  it("never offers a pledge where the pledging UI is off", () => {
    const unpledged = withSteps({ pledged: false });
    expect(nextStep(unpledged, false)).toBeNull();
    expect(nextStep(unpledged, true)).toBe("pledged");
  });

  it("counts done steps against the visible ladder", () => {
    expect(stepsDone(base, true)).toBe(STEP_ORDER.length);
    expect(stepsDone(withSteps({ voted: false }), true)).toBe(STEP_ORDER.length - 1);
  });
});

describe("cardPrimaryFor (one ladder for the card and the table)", () => {
  it("names the next open step and lands in its own control", () => {
    const p = cardPrimaryFor(withSteps({ commented: false }), false);
    expect(p.label).toBe("Say why it matters");
    expect(p.href).toBe(`${base.href}?engage=voice`);
    expect(p.ariaLabel).toBe("Say why it matters: Test Guest on Test Show");
  });

  it("offers a question when every visible step is done, never nothing", () => {
    const p = cardPrimaryFor(base, false);
    expect(p.label).toBe(TERMINAL_CTA_LABEL);
    expect(p.href).toBe(`${base.href}?engage=voice`);
  });

  /*
   * THE LOAD-BEARING BRANCH. An unreadable history must not be walked down the
   * ladder: comment / topic / share may already be done, so offering one tells
   * a fan to redo their own work. Asking a question is the only move with no
   * per-user read at all, so it can never be an accusation.
   */
  it("offers a question — not the ladder — when the history is unreadable", () => {
    const unknown = withSteps({ commented: false, topic: false, shared: false }, {
      stepsKnown: false,
    });
    const p = cardPrimaryFor(unknown, false);
    expect(p.label).toBe(TERMINAL_CTA_LABEL);
    expect(p.label).not.toBe("Say why it matters");
  });

  it("never offers a pledge on a deployment without one", () => {
    const p = cardPrimaryFor(withSteps({ pledged: false }), false);
    expect(p.href).not.toContain("#pledge");
    expect(p.label).not.toMatch(/pledge/i);
  });

  it("is deterministic: the same campaign always gets the same door", () => {
    const c = withSteps({ shared: false });
    expect(cardPrimaryFor(c, false)).toEqual(cardPrimaryFor(c, false));
  });
});

describe("provenSteps (what an unreadable history may claim)", () => {
  const unknown = (steps: Partial<Campaign["steps"]>) =>
    withSteps(steps, { stepsKnown: false });

  it("states only the steps a whole-history batch read proved", () => {
    expect(
      provenSteps(
        unknown({ voted: true, boosted: true, commented: true, topic: true, shared: true }),
        false,
      ),
    ).toEqual(["voted", "boosted"]);
  });

  it("says nothing at all when nothing is proven", () => {
    expect(
      provenSteps(unknown({ voted: false, boosted: false, pledged: false }), true),
    ).toEqual([]);
  });

  it("holds back a pledge chip where the pledging UI is off", () => {
    const c = unknown({ voted: true, boosted: false, pledged: true });
    expect(provenSteps(c, false)).toEqual(["voted"]);
    expect(provenSteps(c, true)).toEqual(["voted", "pledged"]);
  });
});

describe("selfActivity (the fan's own vote, when the room is quiet)", () => {
  const asOf = "2026-08-19T00:00:00Z";

  it("states the fan's own vote as one real line", () => {
    const rows = selfActivity(withSteps({}, { votedOn: "2026-08-07T00:00:00Z" }), asOf);
    expect(rows).toEqual([
      { id: "self-vote-t", kind: "vote", actorName: "You", createdAt: "2026-08-07T00:00:00Z" },
    ]);
  });

  it("says nothing without a snapshot to age against", () => {
    expect(selfActivity(withSteps({}, { votedOn: "2026-08-07T00:00:00Z" }), undefined)).toBeUndefined();
  });

  it("says nothing for a display-string date, which V8 would happily read as 2001", () => {
    expect(selfActivity(withSteps({}, { votedOn: "Apr 2" }), asOf)).toBeUndefined();
  });

  it("says nothing when there is no vote to state", () => {
    expect(selfActivity(withSteps({ voted: false }, { votedOn: null }), asOf)).toBeUndefined();
  });
});

describe("campaignStatus", () => {
  it("closing-in beats surging: near-goal wins even with a hot week", () => {
    // 95 → goal 100 (5 left, inside max(12, 5%)=12) with a 40-vote week.
    expect(campaignStatus(withSteps({}, { votes: 95, votesThisWeek: 40 }))).toBe("closing-in");
  });

  it("surging at >= 25 votes this week, steady below", () => {
    expect(campaignStatus(withSteps({}, { votes: 890, votesThisWeek: 31 }))).toBe("surging");
    expect(campaignStatus(withSteps({}, { votes: 175, votesThisWeek: 9 }))).toBe("steady");
  });
});

describe("goal math stays on the shared product helper", () => {
  it("agrees with getFOMOMilestone for the seeded campaigns", () => {
    expect(campaignGoal(890)).toBe(1000); // iconic rung
    expect(campaignGoal(333)).toBe(370); // no iconic rung fits → synthesized ~90% goal
    expect(campaignGoal(175)).toBe(200);
    expect(campaignGoal(95)).toBe(100);
  });

  it("captions with locale-pinned counts", () => {
    expect(goalCaption(890)).toBe("110 to 1,000");
    expect(formatCount(1185)).toBe("1,185");
  });
});

describe("stepHref opens the flow instead of scrolling to it", () => {
  // A `?f=<section>` link only SCROLLS. A row that says "Say why it matters"
  // has to land the fan IN the control, so the nomination page now honours
  // ?engage=voice|rally and these links use it (Ankit, round 3).
  it("sends comment and topic to the Add Your Voice flow", () => {
    expect(stepHref(base, "commented")).toBe(`${base.href}?engage=voice`);
    expect(stepHref(base, "topic")).toBe(`${base.href}?engage=voice`);
  });

  it("sends share to the rally form", () => {
    expect(stepHref(base, "shared")).toBe(`${base.href}?engage=rally`);
  });

  it("leaves vote and boost on the bare page — both controls are above the fold", () => {
    expect(stepHref(base, "voted")).toBe(base.href);
    expect(stepHref(base, "boosted")).toBe(base.href);
  });

  it("never emits the old scroll-only parameter", () => {
    for (const step of STEP_ORDER) {
      expect(stepHref(base, step)).not.toContain("?f=");
    }
  });
});

describe("buildNextActions", () => {
  const rows = buildNextActions(CAMPAIGNS, WATCH_EPISODES);

  // Every campaign here came from the fan's favourites, and voting is what
  // creates one — so the band never asks for a vote. It offers the moves that
  // come after one, and each is an invitation rather than a claim about what
  // the fan has or has not done.
  it("never tells a fan who backs a nomination to go and vote for it", () => {
    for (const r of rows) {
      expect(r.label).not.toMatch(/cast your vote/i);
      expect(r.detail).not.toMatch(/haven't voted|have not voted/i);
    }
  });

  it("offers the moves that come after a vote", () => {
    const labels = rows.map((r) => r.label).join(" | ");
    expect(labels).toMatch(/Say why it matters|Suggest a topic|Ask a question|Rally more friends|Boost this nomination/);
  });

  it("leads with a campaign that still has a readable step open", () => {
    expect(rows[0].label).toContain("Say why it matters");
  });

  it("caps campaign rows at 3 and appends the watchlist row", () => {
    expect(rows).toHaveLength(4);
    expect(rows[rows.length - 1].id).toBe("episodes-watchlist");
    expect(rows[rows.length - 1].label).toContain("2 new breakdowns");
  });

  // A campaign with every TRACKED step done is not finished — questions and
  // boosts have no per-user read, so they are always genuinely open. It still
  // earns a row, but only one of those two, and never a tracked step it has
  // already completed.
  it("offers a fully-tracked-done campaign only the moves with no per-user read", () => {
    const done = buildNextActions([base], []);
    expect(done).toHaveLength(1);
    expect(["Ask", "Boost"]).toContain(done[0].chip);
  });

  // The band carries the same dead-link risk the card's ladder did: with the
  // pledging UI off, "Pledge this nomination" points at a `#pledge` section the
  // nomination page does not render.
  it("never offers a pledge row where the pledging UI is off", () => {
    const rows = buildNextActions([withSteps({ pledged: false, boosted: true })], []);
    expect(rows[0].chip).not.toBe("Pledge");
    expect(rows[0].href).not.toContain("#pledge");
  });
});

describe("seeded data integrity", () => {
  it("every campaign links to a real slug-first nomination page", () => {
    for (const c of CAMPAIGNS) {
      expect(c.href).toMatch(/^\/podcasts\/[a-z0-9-]+\/guests\/[a-z0-9_-]+$/i);
    }
  });

  it("every image URL is https and raw (proxying happens at render, g66/g67)", () => {
    const urls = [
      ...CAMPAIGNS.flatMap((c) => [c.guestImageUrl, c.podcastImageUrl]),
      ...WATCH_EPISODES.map((e) => e.imageUrl),
      ...SUGGESTIONS.flatMap((s) => [s.guestImageUrl, s.podcastImageUrl]),
    ].filter((u): u is string => u !== null);
    for (const u of urls) {
      expect(u).toMatch(/^https:\/\//);
      expect(u).not.toContain("/api/v2/image-proxy");
    }
  });

  it("a voted campaign carries its vote date; an unvoted one carries none", () => {
    for (const c of CAMPAIGNS) {
      if (c.steps.voted) expect(c.votedOn).not.toBeNull();
      else expect(c.votedOn).toBeNull();
    }
  });
});

describe("engagementTotals (the masthead rail's single source)", () => {
  it("counts each step across the seeded campaigns", () => {
    expect(engagementTotals(CAMPAIGNS)).toEqual({
      votes: 4,
      comments: 2,
      shares: 3,
      topics: 2,
      boosts: 1,
      // ZERO, and it stays zero: saving is off and no pledge has ever been
      // recorded, so a seeded fixture claiming one would be the fabricated-metric
      // class. The masthead pushes the cell only when this is above zero (P6-R6),
      // so a zero here is the whole-phase state of that cell -- absent.
      pledges: 0,
    });
  });

  it("agrees with the board's own per-card done counts", () => {
    const t = engagementTotals(CAMPAIGNS);
    const dotsTotal = CAMPAIGNS.reduce((n, c) => n + stepsDone(c, false), 0);
    expect(t.votes + t.comments + t.shares + t.topics + t.boosts).toBe(dotsTotal);
  });
});

describe("suggestionVotesLabel (weak-count rule)", () => {
  it("never renders a numeral under 25", () => {
    expect(suggestionVotesLabel(3)).not.toMatch(/\d/);
    expect(suggestionVotesLabel(24)).not.toMatch(/\d/);
    expect(suggestionVotesLabel(25)).toBe("25 votes");
  });

  it("holds for every seeded suggestion", () => {
    for (const s of SUGGESTIONS) {
      if (s.votes < 25) expect(suggestionVotesLabel(s.votes)).not.toMatch(/\d/);
    }
  });
});

describe("isBackedRecommendation", () => {
  const backed = { ...base, id: "pod-1:prof-1", href: "/podcasts/jre/guests/sam-altman", podcastId: "pod-1", nomineeXHandle: "@sama" };

  it("matches by the campaign id", () => {
    expect(isBackedRecommendation({ top_podcast_id: "pod-1", nominee_profile_id: "prof-1" }, [backed])).toBe(true);
  });

  it("matches a personalized row that has no nominee id, by page URL or by show + handle", () => {
    const byUrl = { top_podcast_id: "pod-1", nominee_profile_id: "", nominee: { slug: "sam-altman" }, podcast: { slug: "jre" } };
    const byHandle = { top_podcast_id: "pod-1", nominee_profile_id: "", x_handle: "SAMA" };
    expect(isBackedRecommendation(byUrl, [backed])).toBe(true);
    expect(isBackedRecommendation(byHandle, [backed])).toBe(true);
  });

  it("does not match another nomination, or the same handle on another show", () => {
    expect(isBackedRecommendation({ top_podcast_id: "pod-1", nominee_profile_id: "prof-2", x_handle: "@jensen" }, [backed])).toBe(false);
    expect(isBackedRecommendation({ top_podcast_id: "pod-2", nominee_profile_id: "", x_handle: "@sama" }, [backed])).toBe(false);
  });
});

