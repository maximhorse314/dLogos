import {
  deltaDirection, deriveJourneyStage, fanScore, fansToCsv, formatUsd,
  engagementBreakdown, JOURNEY_STAGES, milestoneProgress, moveSection, rankFans,
  renderTemplate, sortEpisodesForDisplay, tierForScore,
  resolveGuestQuery, filterGuestRows, regenerateOutreach,
  BOOST_IMPRESSIONS_PER_DOLLAR, boostImpressions, impressionRows, totalImpressions,
  releasesByCause, totalReleased, drivenTotals, campaignsInPosts, milestonesFor,
  liveCampaigns, findCampaign, committedForLadder, suggestedRungThresholds,
  topicTargetLabel, matchesTopicTarget, searchTopics, topQuestionsByVotes,
  matchesTopicAudience, groupTopicsByGuest,
  parseDurationMinutes, totalRuntimeMinutes, averageRuntimeMinutes, transcriptionQuote,
  TRANSCRIPTION_RATE_PER_HOUR_CENTS, TIER_DISCOUNT_PCT, pushAudiences, sponsorAssetBlocks,
  formatCount,
  studioTabBadges, HOT_TOPIC_UPVOTES, attentionDoneKey,
  PERMISSION_GROUPS, defaultAreasForRole, permissionGroupLabels,
  integrationsByCategory, searchBeneficiaries, messageStatus,
  FAN_TABLE_PAGE, visibleFanRows, trendPoints, pageViewRows, showsGtmPlan,
  outreachVariant, shareVariant, CANNED_OUTREACH_ANGLES,
  PLATFORM_FEE_PCT, dealSplit, surfaceKind, sortSponsors, rankZeitgeist, overviewBlocks,
  reachGuestPicks, averageCampaignPageViews, STUDIO_SETTING_GROUPS, defaultStudioSettings,
  searchStudio, countHits, pushRecentSearch, RECENT_SEARCH_CAP, RECOMMENDED_SEARCHES,
  SEARCH_GROUP_LIMIT, VOICE_QUESTIONS, answerStudioQuestion, remainingVoiceQuestions,
  resolveQuery, resolveFanQuery, matchesFan, searchFans,
  resolveTopicQuery, matchesTopicState, resolveEpisodeQuery, matchesEpisode, searchEpisodes,
  widgetTraffic, WIDGET_SOURCE_LABEL,
  partnerOrgLabel, PARTNER_LABEL_BUDGET,
} from "../studioLogic";
import { studioData } from "../data";
import { ALL_STUDIO_TAB_IDS, STUDIO_TAB_IDS } from "../types";
import type { EngagementSignals, JourneySignals } from "../studioLogic";
import type {
  CampaignMoney, CauseSupportPost, EpisodeRow, FanRow, GuestRequest, GuestStatus,
  ImpactMoment, Integration, IntegrationCategory, Milestone, PageSection,
  SocialImpressions, Sponsor, TopicRow, ZeitgeistItem,
} from "../types";

const fan = (over: Partial<FanRow>): FanRow => ({
  id: "f1", name: "Nina Alvarez", handle: "@nina", email: "nina@example.com",
  imageUrl: null, votes: 0, topics: 0, comments: 0, shares: 0, referrals: 0,
  boostsCents: 0, pledgesCents: 0, firstSeen: "Mar 2026", timeline: [],
  pledgeDetails: [], boostDetails: [], ...over,
});

describe("fanScore", () => {
  it("weights each column as documented", () => {
    expect(fanScore(fan({ votes: 2 }))).toBe(20);
    expect(fanScore(fan({ topics: 1, comments: 2 }))).toBe(25);
    expect(fanScore(fan({ shares: 1, referrals: 1 }))).toBe(33);
    expect(fanScore(fan({ boostsCents: 2500, pledgesCents: 10000 }))).toBe(125);
  });
});

describe("rankFans", () => {
  it("sorts by score desc and tie-breaks by id so equal fans never reshuffle", () => {
    const a = fan({ id: "a", votes: 1 });
    const b = fan({ id: "b", votes: 1 });
    const c = fan({ id: "c", votes: 5 });
    expect(rankFans([b, c, a]).map((f) => f.id)).toEqual(["c", "a", "b"]);
  });
  it("does not mutate its input", () => {
    const input = [fan({ id: "a" }), fan({ id: "b", votes: 9 })];
    const before = input.map((f) => f.id);
    rankFans(input);
    expect(input.map((f) => f.id)).toEqual(before);
  });
});

describe("fansToCsv", () => {
  it("emits the exact header and quotes fields containing commas", () => {
    const rows = fansToCsv([fan({ name: "Alvarez, Nina \"N\"", votes: 3, boostsCents: 1650 })]).split("\n");
    expect(rows[0]).toBe("name,handle,email,votes,topics,comments,shares,referrals,boosts_usd,pledges_usd,score");
    expect(rows[1]).toContain("\"Alvarez, Nina \"\"N\"\"\"");
    expect(rows[1]).toContain("16.50");
  });
  it("masks anonymous rows", () => {
    const csv = fansToCsv([fan({ isAnonymous: true, name: "SHOULD NOT APPEAR", email: "no@example.com" })]);
    expect(csv).toContain("Anonymous supporter");
    expect(csv).not.toContain("SHOULD NOT APPEAR");
    expect(csv).not.toContain("no@example.com");
  });
});

describe("milestoneProgress", () => {
  const ladder: Milestone[] = [
    { id: "m1", thresholdCents: 100000, reward: "a", nominationId: null },
    { id: "m2", thresholdCents: 500000, reward: "b", nominationId: null },
  ];
  it("below the first rung: no current, pct measured from zero", () => {
    const p = milestoneProgress(50000, ladder);
    expect(p.current).toBeNull();
    expect(p.next?.id).toBe("m1");
    expect(p.pctToNext).toBe(50);
  });
  it("between rungs: pct measured within the span, not from zero", () => {
    const p = milestoneProgress(300000, ladder);
    expect(p.current?.id).toBe("m1");
    expect(p.next?.id).toBe("m2");
    expect(p.pctToNext).toBe(50); // (300k-100k)/(500k-100k)
  });
  it("past the ladder: complete", () => {
    const p = milestoneProgress(600000, ladder);
    expect(p.current?.id).toBe("m2");
    expect(p.next).toBeNull();
    expect(p.pctToNext).toBe(100);
  });
  it("empty ladder", () => {
    expect(milestoneProgress(100, [])).toEqual({ current: null, next: null, pctToNext: 0 });
  });
});

describe("renderTemplate", () => {
  it("replaces known tokens and leaves unknown tokens literal", () => {
    expect(renderTemplate("Hi {{guest}} from {{podcast}} {{nope}}", { guest: "Ada", podcast: "The Show" }))
      .toBe("Hi Ada from The Show {{nope}}");
  });
});

describe("moveSection", () => {
  const secs: PageSection[] = [
    { id: "a", label: "A", visible: true },
    { id: "b", label: "B", visible: true },
    { id: "c", label: "C", visible: false },
  ];
  it("moves a section and returns a new array", () => {
    const out = moveSection(secs, "b", -1);
    expect(out.map((s) => s.id)).toEqual(["b", "a", "c"]);
    expect(secs.map((s) => s.id)).toEqual(["a", "b", "c"]);
  });
  it("no-ops at the bounds", () => {
    expect(moveSection(secs, "a", -1).map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(moveSection(secs, "c", 1).map((s) => s.id)).toEqual(["a", "b", "c"]);
  });
});

describe("format + delta", () => {
  it("formatUsd pads cents only when needed", () => {
    expect(formatUsd(125000)).toBe("$1,250");
    expect(formatUsd(1250)).toBe("$12.50");
  });
  it("deltaDirection", () => {
    expect(deltaDirection(3)).toBe("up");
    expect(deltaDirection(-1)).toBe("down");
    expect(deltaDirection(0)).toBe("flat");
  });
});

describe("deriveJourneyStage", () => {
  const signals = (over: Partial<JourneySignals> = {}): JourneySignals => ({
    pageCustomized: false, hasContactedGuest: false, hasAppearedGuest: false,
    releasedCents: 0, ...over,
  });

  it("starts at joined when nothing has happened yet", () => {
    expect(deriveJourneyStage(signals())).toBe("joined");
  });

  it("advances one node per signal", () => {
    expect(deriveJourneyStage(signals({ pageCustomized: true }))).toBe("page_live");
    expect(deriveJourneyStage(signals({ pageCustomized: true, hasContactedGuest: true }))).toBe("first_campaign");
    expect(deriveJourneyStage(signals({ pageCustomized: true, hasContactedGuest: true, hasAppearedGuest: true })))
      .toBe("first_episode");
    expect(deriveJourneyStage(signals({ releasedCents: 1 }))).toBe("impact_released");
  });

  it("reports the FURTHEST node reached, not the first gap", () => {
    // A show can release impact without ever ticking the page-setup box; the
    // band must not stall on an earlier node just because it was skipped.
    expect(deriveJourneyStage(signals({ pageCustomized: false, hasAppearedGuest: true }))).toBe("first_episode");
    expect(deriveJourneyStage(signals({ releasedCents: 264000 }))).toBe("impact_released");
  });

  it("prefers impact_released when BOTH it and first_episode are true", () => {
    // The seeded show is exactly this case: Dubin appeared AND money was
    // released. Without this the two branches can be reordered undetected.
    expect(deriveJourneyStage(signals({ hasAppearedGuest: true, releasedCents: 264000 })))
      .toBe("impact_released");
    expect(deriveJourneyStage(signals({
      pageCustomized: true, hasContactedGuest: true, hasAppearedGuest: true, releasedCents: 264000,
    }))).toBe("impact_released");
  });

  it("treats zero and negative released amounts as no impact yet", () => {
    expect(deriveJourneyStage(signals({ releasedCents: 0, hasAppearedGuest: true }))).toBe("first_episode");
    expect(deriveJourneyStage(signals({ releasedCents: -5, hasAppearedGuest: true }))).toBe("first_episode");
  });

  it("orders JOURNEY_STAGES so the derived stage's index is its position", () => {
    expect(JOURNEY_STAGES).toEqual([
      "joined", "page_live", "first_campaign", "first_episode", "impact_released",
    ]);
    expect(JOURNEY_STAGES.indexOf(deriveJourneyStage(signals({ pageCustomized: true })))).toBe(1);
  });
});

describe("sortEpisodesForDisplay", () => {
  const ep = (id: string) => ({ id }) as unknown as EpisodeRow;
  const list = [ep("a"), ep("b"), ep("c")];

  it("leaves order untouched when nothing is pinned", () => {
    expect(sortEpisodesForDisplay(list, null).map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("moves the pinned episode to position 1 and keeps the rest in order", () => {
    expect(sortEpisodesForDisplay(list, "c").map((e) => e.id)).toEqual(["c", "a", "b"]);
    expect(sortEpisodesForDisplay(list, "b").map((e) => e.id)).toEqual(["b", "a", "c"]);
  });

  it("is a no-op for an unknown id rather than dropping rows", () => {
    expect(sortEpisodesForDisplay(list, "zzz").map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate its input", () => {
    const input = [ep("a"), ep("b")];
    sortEpisodesForDisplay(input, "b");
    expect(input.map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("never duplicates or loses a row", () => {
    const out = sortEpisodesForDisplay(list, "b");
    expect(out).toHaveLength(list.length);
    expect(new Set(out.map((e) => e.id)).size).toBe(list.length);
  });
});

describe("engagementBreakdown", () => {
  const sig = (over: Partial<EngagementSignals> = {}): EngagementSignals => ({
    votes: 0, topics: 0, pledges: 0, shares: 0, fans: 1000, ...over,
  });

  it("scores zero engagement at the bottom tier", () => {
    const b = engagementBreakdown(sig());
    expect(b.score).toBe(0);
    expect(b.tier.id).toBe("listening");
  });

  it("never divides by zero when there are no fans yet", () => {
    const b = engagementBreakdown(sig({ fans: 0, votes: 500 }));
    expect(Number.isFinite(b.score)).toBe(true);
    expect(b.score).toBe(0);
  });

  it("clamps to 100 rather than overflowing the meter", () => {
    expect(engagementBreakdown(sig({ votes: 99999, topics: 9999 })).score).toBe(100);
  });

  it("puts every tier boundary on the documented floor", () => {
    // floors: 0 / 25 / 50 / 75
    expect(tierForScore(0).id).toBe("listening");
    expect(tierForScore(24).id).toBe("listening");
    expect(tierForScore(25).id).toBe("voting");
    expect(tierForScore(49).id).toBe("voting");
    expect(tierForScore(50).id).toBe("shaping");
    expect(tierForScore(74).id).toBe("shaping");
    expect(tierForScore(75).id).toBe("cocreating");
    expect(tierForScore(100).id).toBe("cocreating");
  });

  it("reports the next tier and the gap, and nothing beyond the top", () => {
    // 300 votes per 1,000 fans = 27 points, i.e. genuinely mid-ladder.
    const mid = engagementBreakdown(sig({ votes: 300 }));
    expect(mid.tier.id).toBe("voting");
    expect(mid.next?.id).toBe("shaping");
    expect(mid.pointsToNext).toBe((mid.next?.floor ?? 0) - mid.score);
    const top = engagementBreakdown(sig({ votes: 99999, topics: 9999 }));
    expect(top.next).toBeNull();
    expect(top.pointsToNext).toBe(0);
  });

  it("breaks the score into parts that sum to it EXACTLY", () => {
    // The widget prints these rows under the meter; if they don't add up to
    // the number above them, a reader can falsify the whole widget by adding.
    const cases: EngagementSignals[] = [
      sig({ votes: 19800, topics: 1180, pledges: 1240, shares: 2180, fans: 42300 }),
      sig({ votes: 3, topics: 1, pledges: 1, shares: 1, fans: 97 }),
      sig({ votes: 777, topics: 13, pledges: 29, shares: 51, fans: 1234 }),
      sig({ votes: 1, fans: 3 }),
    ];
    for (const c of cases) {
      const b = engagementBreakdown(c);
      expect(b.parts.reduce((n, p) => n + p.points, 0)).toBe(b.score);
      expect(b.parts.every((p) => p.points >= 0)).toBe(true);
    }
  });

  it("names all four inputs so the rows explain the number", () => {
    const b = engagementBreakdown(sig({ votes: 100, topics: 10, pledges: 5, shares: 20 }));
    expect(b.parts.map((p) => p.key).sort()).toEqual(["pledges", "shares", "topics", "votes"]);
  });
});

describe("resolveGuestQuery", () => {
  it("returns an empty query for blank input", () => {
    const q = resolveGuestQuery("   ");
    expect(q).toEqual({ status: null, text: "", interpreted: null });
  });

  it("maps canned natural-language phrasings onto a status filter", () => {
    expect(resolveGuestQuery("show me everyone contacted").status).toBe("contacted");
    expect(resolveGuestQuery("who is scheduled").status).toBe("scheduled");
    expect(resolveGuestQuery("guests who already appeared").status).toBe("appeared");
    expect(resolveGuestQuery("SHOW ME EVERYONE CONTACTED").status).toBe("contacted");
  });

  it("reads a negation as 'new' rather than matching the word it negates", () => {
    // "not contacted" contains "contacted"; naive substring order gets this
    // exactly backwards and silently shows the opposite set.
    expect(resolveGuestQuery("who has not been contacted").status).toBe("new");
    expect(resolveGuestQuery("everyone we haven't contacted yet").status).toBe("new");
  });

  it("echoes what it understood, so the host can see it guessed", () => {
    expect(resolveGuestQuery("show me everyone contacted").interpreted).toMatch(/contacted/i);
    expect(resolveGuestQuery("attia").interpreted).toBeNull();
  });

  it("falls back to plain text search when nothing is recognised", () => {
    const q = resolveGuestQuery("attia");
    expect(q.status).toBeNull();
    expect(q.text).toBe("attia");
  });
});

describe("filterGuestRows", () => {
  const g = (over: Partial<GuestRequest>): GuestRequest => ({
    id: "x", name: "Mark Suster", handle: "@msuster", imageUrl: null, bio: "Venture investor.",
    votes: 10, votesThisWeek: 1, votesTrend: [1], questionsTrend: [1], status: "new",
    topQuestions: [], topVoters: [],
    dossier: null, appearances: [], nominationUrl: "", isReal: false, voteSources: [], ...over,
  });
  const rows = [
    g({ id: "a", name: "Mark Suster", status: "new" }),
    g({ id: "b", name: "Palmer Luckey", status: "contacted", handle: "@palmerluckey" }),
    g({ id: "c", name: "Kara Nortman", status: "contacted", handle: null }),
  ];

  it("returns everything for an empty query", () => {
    expect(filterGuestRows(rows, resolveGuestQuery("")).length).toBe(3);
  });
  it("filters by the interpreted status", () => {
    expect(filterGuestRows(rows, resolveGuestQuery("show me everyone contacted")).map((r) => r.id))
      .toEqual(["b", "c"]);
  });
  it("matches name and handle case-insensitively on a text query", () => {
    expect(filterGuestRows(rows, resolveGuestQuery("LUCKEY")).map((r) => r.id)).toEqual(["b"]);
    expect(filterGuestRows(rows, resolveGuestQuery("@msuster")).map((r) => r.id)).toEqual(["a"]);
  });
  it("does not throw on an X-less guest", () => {
    expect(() => filterGuestRows(rows, resolveGuestQuery("kara"))).not.toThrow();
    expect(filterGuestRows(rows, resolveGuestQuery("kara")).map((r) => r.id)).toEqual(["c"]);
  });
});

describe("regenerateOutreach", () => {
  const body = "Hi Ada.\n\nSecond line.\n\nThird line.";

  it("returns the body untouched when there is no fresh input", () => {
    expect(regenerateOutreach(body, "   ", 0)).toBe(body);
  });

  it("visibly incorporates the fresh input", () => {
    for (const v of [0, 1, 2]) {
      expect(regenerateOutreach(body, "we share a publisher", v)).toContain("we share a publisher");
    }
  });

  it("produces a DIFFERENT variant each time it is regenerated", () => {
    const outs = [0, 1, 2].map((v) => regenerateOutreach(body, "we share a publisher", v));
    expect(new Set(outs).size).toBe(3);
  });

  it("cycles variants rather than running out", () => {
    expect(regenerateOutreach(body, "x", 3)).toBe(regenerateOutreach(body, "x", 0));
  });

  it("keeps the original body intact inside every variant", () => {
    for (const v of [0, 1, 2]) {
      expect(regenerateOutreach(body, "note", v)).toContain("Second line.");
    }
  });
});

/* ── Pledges v2 ────────────────────────────────────────────────────────── */

describe("boostImpressions", () => {
  it("values a dollar of boost at the rate fans are quoted on the slider", () => {
    expect(boostImpressions(100)).toBe(BOOST_IMPRESSIONS_PER_DOLLAR);
    expect(boostImpressions(918000)).toBe(918000);
  });
  it("has no reach to report below zero", () => {
    expect(boostImpressions(0)).toBe(0);
    expect(boostImpressions(-500)).toBe(0);
  });
});

describe("impressionRows", () => {
  const social: SocialImpressions = {
    ownPosts: 10, ownImpressions: 5000,
    taggedPosts: 20, taggedImpressions: 2000,
    podcastPageViews: 700,
  };
  const campaigns: CampaignMoney[] = [
    { guestId: "a", guestName: "A", committedCents: 100, chargedCents: 0, pageViews: 200 },
    { guestId: "b", guestName: "B", committedCents: 100, chargedCents: 0, pageViews: 100 },
  ];

  it("rolls page views up from BOTH halves, show page and nomination pages", () => {
    const rows = impressionRows(0, social, campaigns);
    expect(rows.find((r) => r.key === "pages")?.value).toBe(1000);
  });

  it("sums to the headline the card prints above it", () => {
    // The widget derives its total from these rows, so a reader who adds the
    // column has to land on the same number.
    const rows = impressionRows(1000, social, campaigns);
    expect(totalImpressions(rows)).toBe(1000 + 5000 + 2000 + 1000);
  });

  it("states the boost rate in the row, since that value is derived not measured", () => {
    const boost = impressionRows(500000, social, campaigns).find((r) => r.key === "boost");
    expect(boost?.value).toBe(500000);
    expect(boost?.detail).toContain("100");
  });
});

describe("releasesByCause", () => {
  const moments: ImpactMoment[] = [
    { id: "m1", dateLabel: "Jan", title: "t", detail: "d", releases: [] },
    { id: "m2", dateLabel: "Feb", title: "t", detail: "d", releases: [{ causeId: "x", cents: 1000 }] },
    {
      id: "m3", dateLabel: "Mar", title: "t", detail: "d",
      releases: [{ causeId: "x", cents: 500 }, { causeId: "y", cents: 2000 }],
    },
  ];

  it("adds a cause's releases across every moment", () => {
    expect(releasesByCause(moments)).toEqual([
      { causeId: "y", cents: 2000 },
      { causeId: "x", cents: 1500 },
    ]);
  });

  it("agrees with the total, because the cards and the timeline are one array", () => {
    expect(releasesByCause(moments).reduce((n, r) => n + r.cents, 0)).toBe(totalReleased(moments));
  });

  it("reports nothing rather than a zero row when no money has moved", () => {
    expect(releasesByCause([moments[0] as ImpactMoment])).toEqual([]);
    expect(totalReleased([moments[0] as ImpactMoment])).toBe(0);
  });
});

describe("drivenTotals", () => {
  const post = (over: Partial<CauseSupportPost>): CauseSupportPost => ({
    id: "p", dateLabel: "Jan", platform: "X", text: "t", campaign: "Mark Suster",
    visitors: 100, newFans: 10, pledgedCents: 1000, ...over,
  });
  const posts = [
    post({ id: "p1" }),
    post({ id: "p2", campaign: "Michael Dubin", visitors: 50, newFans: 5, pledgedCents: 500 }),
  ];

  it("totals every post when no campaign is chosen", () => {
    expect(drivenTotals(posts, null)).toEqual({ posts: 2, visitors: 150, newFans: 15, pledgedCents: 1500 });
  });

  it("totals ONLY the rows the filter leaves on screen", () => {
    expect(drivenTotals(posts, "Michael Dubin")).toEqual({
      posts: 1, visitors: 50, newFans: 5, pledgedCents: 500,
    });
  });

  it("returns zeroes for a campaign with no posts rather than falling back to all", () => {
    expect(drivenTotals(posts, "Nobody")).toEqual({ posts: 0, visitors: 0, newFans: 0, pledgedCents: 0 });
  });

  it("lists campaigns once, in the order they appear", () => {
    expect(campaignsInPosts([...posts, post({ id: "p3" })])).toEqual(["Mark Suster", "Michael Dubin"]);
  });
});

describe("milestonesFor", () => {
  const rungs: Milestone[] = [
    { id: "a", thresholdCents: 500, reward: "show", nominationId: null },
    { id: "b", thresholdCents: 100, reward: "show2", nominationId: null },
    { id: "c", thresholdCents: 900, reward: "attia", nominationId: "g-attia" },
  ];

  it("treats null as the SHOW-WIDE ladder, not as 'any ladder'", () => {
    expect(milestonesFor(rungs, null).map((m) => m.id)).toEqual(["b", "a"]);
  });
  it("keeps a nomination's rungs to that nomination", () => {
    expect(milestonesFor(rungs, "g-attia").map((m) => m.id)).toEqual(["c"]);
    expect(milestonesFor(rungs, "g-nobody")).toEqual([]);
  });
});

describe("liveCampaigns + committedForLadder", () => {
  const guest = (id: string, status: GuestStatus): GuestRequest => ({
    id, name: id, handle: null, imageUrl: null, bio: "", votes: 0, votesThisWeek: 0,
    votesTrend: [], questionsTrend: [], status, topQuestions: [], topVoters: [], dossier: null,
    appearances: [], nominationUrl: "", isReal: false, voteSources: [],
  });
  const campaigns: CampaignMoney[] = [
    { guestId: "a", guestName: "A", committedCents: 100, chargedCents: 0, pageViews: 0 },
    { guestId: "b", guestName: "B", committedCents: 900, chargedCents: 0, pageViews: 0 },
    { guestId: "c", guestName: "C", committedCents: 500, chargedCents: 0, pageViews: 0 },
  ];
  const guests = [guest("a", "new"), guest("b", "appeared"), guest("c", "scheduled")];

  it("drops campaigns whose guest already appeared and ranks the rest by money", () => {
    expect(liveCampaigns(campaigns, guests).map((c) => c.guestId)).toEqual(["c", "a"]);
  });

  it("measures a nomination's ladder against ITS OWN money, never the show's", () => {
    // Using the show-wide total would mark rungs crossed that this campaign's
    // backers never funded.
    expect(committedForLadder("a", campaigns, 999999)).toBe(100);
    expect(committedForLadder(null, campaigns, 999999)).toBe(999999);
    expect(committedForLadder("unknown", campaigns, 999999)).toBe(999999);
  });

  it("finds a campaign by id and nothing for the show-wide ladder", () => {
    expect(findCampaign(campaigns, "b")?.guestName).toBe("B");
    expect(findCampaign(campaigns, null)).toBeNull();
  });
});

/* ── Topics & questions v2 ─────────────────────────────────────────────── */

const topic = (over: Partial<TopicRow>): TopicRow => ({
  id: "t", type: "question", text: "A question", guestName: null,
  target: { kind: "host", name: null }, upvotes: 10, comments: 1, voters: [],
  discussion: [], state: "normal", ...over,
});

describe("topicTargetLabel", () => {
  it("names the guest, because 'for a guest' alone tells the host nothing", () => {
    expect(topicTargetLabel(topic({ target: { kind: "guest", name: "Kara Nortman" } })))
      .toBe("Ask Kara Nortman");
    expect(topicTargetLabel(topic({ target: { kind: "nomination", name: "Mark Suster" } })))
      .toBe("Mark Suster nomination");
    expect(topicTargetLabel(topic({}))).toBe("For you to answer");
  });
});

describe("matchesTopicTarget", () => {
  it("passes everything on 'all' and one kind otherwise", () => {
    const t = topic({ target: { kind: "guest", name: "X" } });
    expect(matchesTopicTarget(t, "all")).toBe(true);
    expect(matchesTopicTarget(t, "guest")).toBe(true);
    expect(matchesTopicTarget(t, "nomination")).toBe(false);
    expect(matchesTopicTarget(t, "host")).toBe(false);
  });
});

describe("matchesTopicAudience", () => {
  it("collapses guest and nomination into one 'guest' bucket", () => {
    const guest = topic({ target: { kind: "guest", name: "Kara Nortman" } });
    const nomination = topic({ target: { kind: "nomination", name: "Mark Suster" } });
    const host = topic({ target: { kind: "host", name: null } });
    expect(matchesTopicAudience(guest, "guest")).toBe(true);
    expect(matchesTopicAudience(nomination, "guest")).toBe(true);
    expect(matchesTopicAudience(host, "guest")).toBe(false);
    expect(matchesTopicAudience(host, "host")).toBe(true);
    expect(matchesTopicAudience(guest, "host")).toBe(false);
    expect(matchesTopicAudience(guest, "all")).toBe(true);
    expect(matchesTopicAudience(host, "all")).toBe(true);
  });
});

describe("groupTopicsByGuest", () => {
  it("buckets host-directed rows separately and ranks guest buckets by votes", () => {
    const rows = [
      topic({ id: "a", target: { kind: "host", name: null }, upvotes: 3 }),
      topic({ id: "b", guestName: "Kara Nortman", target: { kind: "guest", name: "Kara Nortman" }, upvotes: 5 }),
      topic({ id: "c", guestName: "Kara Nortman", target: { kind: "nomination", name: "Kara Nortman" }, upvotes: 40 }),
      topic({ id: "d", guestName: "Mark Suster", target: { kind: "guest", name: "Mark Suster" }, upvotes: 10 }),
    ];
    const groups = groupTopicsByGuest(rows);
    // Host bucket always pinned first, never competing with a guest's votes.
    expect(groups[0]?.guestName).toBeNull();
    expect(groups[0]?.topics.map((t) => t.id)).toEqual(["a"]);
    // Kara's two rows (guest + nomination) merge into one bucket, ranked
    // above Mark's by total votes.
    expect(groups[1]?.guestName).toBe("Kara Nortman");
    expect(groups[1]?.topics.map((t) => t.id).sort()).toEqual(["b", "c"]);
    expect(groups[1]?.totalUpvotes).toBe(45);
    expect(groups[2]?.guestName).toBe("Mark Suster");
  });

  it("omits the host bucket entirely when nothing is aimed at the host", () => {
    const rows = [topic({ target: { kind: "guest", name: "X" } })];
    expect(groupTopicsByGuest(rows).every((g) => g.guestName !== null)).toBe(true);
  });
});

describe("searchTopics", () => {
  const rows = [
    topic({ id: "a", text: "Seed terms", guestName: "Mark Suster", target: { kind: "nomination", name: "Mark Suster" } }),
    topic({ id: "b", text: "Something else", voters: ["Nina Alvarez"] }),
    topic({
      id: "c", text: "Third", comments: 2,
      discussion: [{ id: "c1", author: "Tobias Vance", handle: "@tobyvance", dateLabel: "Jul", text: "unedited episodes", upvotes: 1 }],
    }),
  ];

  it("returns everything for a blank query", () => {
    expect(searchTopics(rows, "   ")).toHaveLength(3);
  });
  it("matches the question, the guest, a voter and a commenter", () => {
    expect(searchTopics(rows, "seed").map((t) => t.id)).toEqual(["a"]);
    expect(searchTopics(rows, "SUSTER").map((t) => t.id)).toEqual(["a"]);
    expect(searchTopics(rows, "nina").map((t) => t.id)).toEqual(["b"]);
    expect(searchTopics(rows, "tobias").map((t) => t.id)).toEqual(["c"]);
    expect(searchTopics(rows, "unedited").map((t) => t.id)).toEqual(["c"]);
  });
  it("returns nothing rather than everything when there is no match", () => {
    expect(searchTopics(rows, "zzzz")).toEqual([]);
  });
});

describe("topQuestionsByVotes", () => {
  const rows = [
    topic({ id: "a", upvotes: 100 }),
    topic({ id: "b", upvotes: 500, state: "hidden" }),
    topic({ id: "c", upvotes: 300, type: "statement" }),
    topic({ id: "d", upvotes: 300 }),
    topic({ id: "e", upvotes: 300 }),
  ];

  it("shortlists questions only, and never a hidden one", () => {
    // A campaign that advertises a question the host took off the page is a
    // promise the page cannot keep.
    expect(topQuestionsByVotes(rows, 5).map((t) => t.id)).toEqual(["d", "e", "a"]);
  });
  it("breaks upvote ties by id so the shortlist cannot reshuffle on a re-render", () => {
    expect(topQuestionsByVotes(rows, 2).map((t) => t.id)).toEqual(["d", "e"]);
  });
  it("clamps a nonsense size instead of throwing", () => {
    expect(topQuestionsByVotes(rows, 0)).toEqual([]);
    expect(topQuestionsByVotes(rows, -3)).toEqual([]);
    expect(topQuestionsByVotes(rows, 99)).toHaveLength(3);
  });
});

describe("suggestedRungThresholds", () => {
  const rung = (thresholdCents: number): Milestone =>
    ({ id: String(thresholdCents), thresholdCents, reward: "r", nominationId: null });

  it("lands ABOVE the money already committed, so a suggestion is never pre-crossed", () => {
    for (const committed of [290000, 985000, 1460000, 4820000]) {
      for (const t of suggestedRungThresholds(committed, [], 3)) {
        expect(t).toBeGreaterThan(committed);
      }
    }
  });

  it("lands above the ladder's existing top rung, not just above the money", () => {
    // The show-wide ladder holds $48,200 but already tops out at $75,000; a
    // suggestion under that is not a next step.
    const out = suggestedRungThresholds(4820000, [rung(500000), rung(2500000), rung(7500000)], 3);
    for (const t of out) expect(t).toBeGreaterThan(7500000);
  });

  it("is strictly ascending, so two suggestions are never the same figure", () => {
    for (const committed of [45000, 290000, 4820000]) {
      const out = suggestedRungThresholds(committed, [], 3);
      expect(out).toEqual([...out].sort((a, b) => a - b));
      expect(new Set(out).size).toBe(out.length);
    }
  });

  it("rounds to figures a host would write on a page", () => {
    // Nothing below a $1,000 floor, and every value a clean multiple.
    for (const committed of [0, 5000, 45000, 4820000]) {
      for (const t of suggestedRungThresholds(committed, [], 3)) {
        expect(t).toBeGreaterThanOrEqual(100000);
        expect(t % 10000).toBe(0);
      }
    }
  });

  it("asks for none and gets none", () => {
    expect(suggestedRungThresholds(100000, [], 0)).toEqual([]);
    expect(suggestedRungThresholds(100000, [], -2)).toEqual([]);
  });
});

/* ── Episodes v2 + notifications + sponsor assets ──────────────────────── */

describe("parseDurationMinutes", () => {
  it("reads the feed's own formats", () => {
    expect(parseDurationMinutes("2h 04m")).toBe(124);
    expect(parseDurationMinutes("1h 6m")).toBe(66);
    expect(parseDurationMinutes("44m")).toBe(44);
  });

  it("does not read a clip's seconds as minutes", () => {
    // Clip durations look like "2m 10s"; counting the seconds would inflate
    // every cost figure derived from runtime.
    expect(parseDurationMinutes("2m 10s")).toBe(2);
  });

  it("returns 0 for anything unreadable rather than NaN", () => {
    // One odd row must not poison an average.
    expect(parseDurationMinutes("")).toBe(0);
    expect(parseDurationMinutes("unknown")).toBe(0);
    expect(Number.isFinite(parseDurationMinutes("??"))).toBe(true);
  });
});

describe("runtime totals", () => {
  const ep = (duration: string) => ({ duration }) as unknown as EpisodeRow;

  it("sums and averages the real durations", () => {
    const list = [ep("2h 04m"), ep("1h 15m"), ep("44m")];
    expect(totalRuntimeMinutes(list)).toBe(124 + 75 + 44);
    expect(averageRuntimeMinutes(list)).toBe(81);
  });

  it("never divides by zero on an empty catalog", () => {
    expect(averageRuntimeMinutes([])).toBe(0);
    expect(totalRuntimeMinutes([])).toBe(0);
  });
});

describe("transcriptionQuote", () => {
  it("prices by the hour at the published rate", () => {
    expect(transcriptionQuote(60, 0).listCents).toBe(TRANSCRIPTION_RATE_PER_HOUR_CENTS);
    expect(transcriptionQuote(30, 0).listCents).toBe(TRANSCRIPTION_RATE_PER_HOUR_CENTS / 2);
  });

  it("keeps list = discount + pay EXACTLY, at every tier", () => {
    // The card prints all three; a reader who subtracts must find it correct.
    for (const minutes of [0, 44, 75, 751, 1234]) {
      for (const pct of Object.values(TIER_DISCOUNT_PCT)) {
        const q = transcriptionQuote(minutes, pct);
        expect(q.discountCents + q.payCents).toBe(q.listCents);
        expect(q.payCents).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("clamps a nonsense discount instead of paying the host", () => {
    expect(transcriptionQuote(60, 500).payCents).toBe(0);
    expect(transcriptionQuote(60, -20).payCents).toBe(TRANSCRIPTION_RATE_PER_HOUR_CENTS);
  });

  it("rewards every tier above the first, and the top tier most", () => {
    expect(TIER_DISCOUNT_PCT.listening).toBe(0);
    expect(TIER_DISCOUNT_PCT.voting).toBeGreaterThan(TIER_DISCOUNT_PCT.listening);
    expect(TIER_DISCOUNT_PCT.shaping).toBeGreaterThan(TIER_DISCOUNT_PCT.voting);
    expect(TIER_DISCOUNT_PCT.cocreating).toBeGreaterThan(TIER_DISCOUNT_PCT.shaping);
  });
});

describe("pushAudiences", () => {
  const g = (id: string, name: string, votes: number): GuestRequest => ({
    id, name, handle: null, imageUrl: null, bio: "", votes, votesThisWeek: 0, votesTrend: [],
    questionsTrend: [], status: "new", topQuestions: [], topVoters: [], dossier: null,
    appearances: [], nominationUrl: "", isReal: false, voteSources: [],
  });
  const guests = [g("a", "A", 100), g("b", "B", 900), g("c", "C", 500), g("d", "D", 10)];

  it("derives every count from the studio's own figures", () => {
    const out = pushAudiences(42300, 1240, guests);
    expect(out[0]).toMatchObject({ id: "all", count: 42300 });
    expect(out[1]).toMatchObject({ id: "backers", count: 1240 });
  });

  it("offers the three most-wanted nominations, biggest first", () => {
    const out = pushAudiences(1, 1, guests).slice(2);
    expect(out.map((a) => a.count)).toEqual([900, 500, 100]);
    expect(out.map((a) => a.label)).toEqual(["Voters: B", "Voters: C", "Voters: A"]);
  });

  it("explains every audience, so a count is never just a number", () => {
    for (const a of pushAudiences(10, 5, guests)) expect(a.definition.length).toBeGreaterThan(10);
  });

  it("does not mutate the guest list it ranks", () => {
    const before = guests.map((x) => x.id);
    pushAudiences(1, 1, guests);
    expect(guests.map((x) => x.id)).toEqual(before);
  });
});

describe("sponsorAssetBlocks", () => {
  it("quotes only figures that come off the studio's own data", () => {
    const blocks = sponsorAssetBlocks(studioData);
    const all = blocks.map((b) => b.body).join(" ");
    expect(all).toContain(formatCount(studioData.totalFans));
    expect(all).toContain(formatCount(studioData.pledges.backers));
    expect(all).toContain(formatUsd(studioData.pledges.committedCents));
    expect(all).toContain(formatUsd(studioData.pledges.releasedCents));
    expect(all).toContain(formatCount(studioData.guests.reduce((n, g) => n + g.votes, 0)));
  });

  it("counts OPEN requests, not every row on the board", () => {
    // An appeared guest is not something a sponsor can still back.
    const open = studioData.guests.filter((g) => g.status !== "appeared").length;
    expect(sponsorAssetBlocks(studioData)[0]?.body).toContain(`${open} requests are open`);
  });
});

/* ── Round 2 ───────────────────────────────────────────────────────────── */

describe("studioTabBadges", () => {
  const g = (id: string, status: GuestRequest["status"]): GuestRequest => ({
    id, name: id, handle: null, imageUrl: null, bio: "", votes: 10, votesThisWeek: 0, votesTrend: [],
    questionsTrend: [], status, topQuestions: [], topVoters: [], dossier: null,
    appearances: [], nominationUrl: "", isReal: false, voteSources: [],
  });
  const t = (id: string, state: TopicRow["state"], upvotes: number): TopicRow => ({
    id, type: "question", text: id, guestName: null, target: { kind: "host", name: null },
    upvotes, comments: 0, voters: [], discussion: [], state,
  });

  it("badges guests and topics with what Needs-attention would show", () => {
    const studio = {
      guests: [g("a", "new"), g("b", "new"), g("c", "contacted")],
      topics: [t("t1", "normal", HOT_TOPIC_UPVOTES), t("t2", "normal", HOT_TOPIC_UPVOTES - 1)],
    };
    expect(studioTabBadges(studio, [])).toEqual({ guests: 2, topics: 1 });
  });

  it("drops a badge to zero — and off the object — once every row is done", () => {
    const studio = { guests: [g("a", "new")], topics: [] };
    expect(studioTabBadges(studio, [attentionDoneKey("guests", "a")])).toEqual({});
  });

  it("badges fans with the timely messages still waiting on a decision — the deck's own count", () => {
    const base = { guests: [], topics: [] };
    // No message state at all -> no fans key: a zero can never render as a claim.
    expect(studioTabBadges(base, []).fans).toBeUndefined();

    const msgs = studioData.suggestedMessages;
    const withMsgs = {
      ...base,
      data: { suggestedMessages: msgs },
      scheduledMessageIds: [msgs[0].id],
      skippedMessageIds: [msgs[1].id],
    };
    expect(studioTabBadges(withMsgs, []).fans).toBe(msgs.length - 2);
  });

  it("never puts a zero-count key on the object", () => {
    // A badge is a claim that something is waiting; the tab strip only
    // renders one when the key is present at all.
    const badges = studioTabBadges({ guests: [], topics: [] }, []);
    expect(Object.keys(badges)).toHaveLength(0);
  });
});

describe("permission groups", () => {
  it("covers every tab exactly once", () => {
    const claimed = PERMISSION_GROUPS.flatMap((g) => g.tabs);
    // A tab in two groups makes revoking depend on which toggle you found
    // first; a tab in none is silently ungoverned.
    // ALL tabs, not just the shipped ones: a section we are not currently
    // showing is still a place access can be granted or revoked.
    expect([...claimed].sort()).toEqual([...ALL_STUDIO_TAB_IDS].sort());
    expect(new Set(claimed).size).toBe(claimed.length);
  });

  it("gives an Owner everything and an Editor only publishing", () => {
    expect(defaultAreasForRole("Owner")).toHaveLength(PERMISSION_GROUPS.length);
    expect(defaultAreasForRole("Editor")).toEqual(["publishing"]);
    // A Producer runs the show but not the money.
    expect(defaultAreasForRole("Producer")).not.toContain("money");
  });

  it("labels areas in registry order, ignoring unknown ids", () => {
    expect(permissionGroupLabels(["money", "booking", "nonsense"])).toEqual(["Booking", "Money"]);
  });
});

describe("integrationsByCategory", () => {
  const tool = (id: string, category: IntegrationCategory): Integration => ({
    id, name: id, category, detail: "", connected: false,
  });

  it("groups in the fixed order, not first-seen order", () => {
    const groups = integrationsByCategory([tool("a", "Records"), tool("b", "Hosting")]);
    expect(groups.map((g) => g.category)).toEqual(["Hosting", "Records"]);
  });

  it("drops empty categories", () => {
    // A heading with nothing under it reads as a failed load.
    const groups = integrationsByCategory([tool("a", "Social")]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.items.map((i) => i.id)).toEqual(["a"]);
  });

  it("keeps every real row", () => {
    const groups = integrationsByCategory(studioData.integrations);
    const total = groups.reduce((n, g) => n + g.items.length, 0);
    expect(total).toBe(studioData.integrations.length);
  });
});

describe("searchBeneficiaries", () => {
  const dir = studioData.beneficiaryDirectory;

  it("returns the whole directory for an empty query", () => {
    // The field opens onto choices rather than onto nothing.
    expect(searchBeneficiaries(dir, "", [])).toHaveLength(dir.length);
    expect(searchBeneficiaries(dir, "   ", [])).toHaveLength(dir.length);
  });

  it("matches on mission as well as name", () => {
    const hits = searchBeneficiaries(dir, "wells", []);
    expect(hits.map((o) => o.name)).toEqual(["Clean water"]);
  });

  it("removes what is already on the list, case-insensitively", () => {
    const taken = [dir[0]!.name.toUpperCase()];
    const hits = searchBeneficiaries(dir, "", taken);
    expect(hits.map((o) => o.id)).not.toContain(dir[0]!.id);
    expect(hits).toHaveLength(dir.length - 1);
  });

  it("returns nothing when a query matches nothing, so the request path shows", () => {
    expect(searchBeneficiaries(dir, "zzzz no such cause", [])).toEqual([]);
  });
});

describe("messageStatus", () => {
  it("reads scheduled, skipped and pending apart", () => {
    expect(messageStatus("a", ["a"], [])).toBe("scheduled");
    expect(messageStatus("a", [], ["a"])).toBe("skipped");
    expect(messageStatus("a", [], [])).toBe("pending");
  });

  it("prefers scheduled when an id somehow sits in both", () => {
    // Restoring clears both lists, so this cannot happen — but if it ever
    // does, the decision that sends a message must win over the one that
    // does not, so nothing is quietly un-sent.
    expect(messageStatus("a", ["a"], ["a"])).toBe("scheduled");
  });
});

describe("visibleFanRows", () => {
  const rows = Array.from({ length: 12 }, (_, i) => i);

  it("caps at ten until expanded", () => {
    expect(visibleFanRows(rows, false)).toHaveLength(FAN_TABLE_PAGE);
    expect(visibleFanRows(rows, true)).toHaveLength(12);
  });

  it("keeps rank order, so row 1 is still row 1 after expanding", () => {
    expect(visibleFanRows(rows, false)[0]).toBe(0);
    expect(visibleFanRows(rows, true).slice(0, FAN_TABLE_PAGE)).toEqual(visibleFanRows(rows, false));
  });

  it("does not pad a short list", () => {
    expect(visibleFanRows([1, 2], false)).toEqual([1, 2]);
  });
});

describe("trendPoints", () => {
  it("plots the shorter of the two series", () => {
    // Mismatched arrays plot fewer weeks rather than reading undefined as a
    // zero and inventing a crash in demand.
    expect(trendPoints([1, 2, 3], [1, 2])).toHaveLength(2);
  });

  it("labels the last bucket as this week and counts backwards", () => {
    const p = trendPoints([1, 2, 3], [1, 2, 3]);
    expect(p[2]?.label).toBe("This week");
    expect(p[1]?.label).toBe("Last week");
    expect(p[0]?.label).toBe("2 weeks ago");
  });

  it("keeps each series on its own value", () => {
    const p = trendPoints([10, 20], [1, 2]);
    expect(p[1]).toMatchObject({ votes: 20, questions: 2 });
  });

  it("holds for every real guest row", () => {
    for (const g of studioData.guests) {
      expect(g.questionsTrend).toHaveLength(g.votesTrend.length);
      // You cannot file a question on a request without arriving at it.
      g.questionsTrend.forEach((q, i) => expect(q).toBeLessThanOrEqual(g.votesTrend[i] ?? 0));
    }
  });
});

describe("pageViewRows", () => {
  it("sums EXACTLY to the pages row it breaks open", () => {
    const rows = impressionRows(
      studioData.pledges.chargedCents,
      studioData.socialImpressions,
      studioData.campaigns
    );
    const pagesRow = rows.find((r) => r.key === "pages");
    const parts = pageViewRows(studioData.socialImpressions, studioData.campaigns);
    expect(parts.reduce((n, p) => n + p.value, 0)).toBe(pagesRow?.value);
  });

  it("leads with the show page, then ranks nomination pages by views", () => {
    const parts = pageViewRows(studioData.socialImpressions, studioData.campaigns);
    expect(parts[0]?.key).toBe("podcast");
    const views = parts.slice(1).map((p) => p.value);
    expect([...views].sort((a, b) => b - a)).toEqual(views);
  });

  it("names one row per campaign, plus the show page", () => {
    const parts = pageViewRows(studioData.socialImpressions, studioData.campaigns);
    expect(parts).toHaveLength(studioData.campaigns.length + 1);
  });
});

describe("showsGtmPlan", () => {
  it("stays hidden on a request nobody has moved", () => {
    // Nothing to promote yet: the plan would be a plan for no moment.
    expect(showsGtmPlan("new", false)).toBe(false);
  });

  it("appears once the request is moving", () => {
    expect(showsGtmPlan("contacted", false)).toBe(true);
    expect(showsGtmPlan("scheduled", false)).toBe(true);
    expect(showsGtmPlan("new", true)).toBe(true);
  });

  it("goes away once the episode has happened, even for a host-started one", () => {
    // The run-up is over; a run-up plan after the fact is noise.
    expect(showsGtmPlan("appeared", false)).toBe(false);
    expect(showsGtmPlan("appeared", true)).toBe(false);
  });
});

describe("outreachVariant", () => {
  const body = "Hi there.\n\nSecond paragraph.";

  it("runs with an EMPTY input, which is the whole point of labelling it optional", () => {
    const out = outreachVariant(body, "", 0);
    expect(out).not.toBe(body);
    expect(out.length).toBeGreaterThan(body.length);
  });

  it("uses a canned angle when nothing is typed", () => {
    const out = outreachVariant(body, "", 0);
    expect(CANNED_OUTREACH_ANGLES.some((a) => out.includes(a))).toBe(true);
  });

  it("cycles the canned angles, so regenerating twice gives two shapes", () => {
    const a = outreachVariant(body, "", 0);
    const b = outreachVariant(body, "", 1);
    expect(a).not.toBe(b);
  });

  it("splices the host's own line VERBATIM when there is one", () => {
    const out = outreachVariant(body, "we met in Boulder", 0);
    expect(out).toContain("we met in Boulder");
    // The canned angle must not ride along beside it.
    expect(CANNED_OUTREACH_ANGLES.some((x) => out.includes(x))).toBe(false);
  });

  it("never indexes off the end of the angle list", () => {
    for (let v = 0; v < CANNED_OUTREACH_ANGLES.length * 3; v++) {
      expect(typeof outreachVariant(body, "", v)).toBe("string");
    }
  });
});

describe("shareVariant", () => {
  const asset = studioData.shareAssets[0]!;

  it("cycles the asset's own wordings rather than mangling one string", () => {
    const pool = [asset.body, ...asset.variants];
    for (let v = 0; v < pool.length; v++) {
      expect(pool).toContain(shareVariant(asset, "", v));
    }
  });

  it("wraps the pool instead of running out", () => {
    const pool = [asset.body, ...asset.variants];
    expect(shareVariant(asset, "", pool.length)).toBe(shareVariant(asset, "", 0));
  });

  it("prepends an idea on the same line for a one-line asset", () => {
    const out = shareVariant(asset, "recording is booked", 0);
    expect(out.startsWith("recording is booked. ")).toBe(true);
  });

  it("gives a multi-paragraph asset its own opening line", () => {
    const multi = studioData.shareAssets.find((a) => a.body.includes("\n"))!;
    expect(shareVariant(multi, "recording is booked", 0)).toContain("recording is booked.\n\n");
  });

  it("ships two more wordings for every asset", () => {
    // The modal's whole premise is a choice of wording, not one draft.
    for (const a of studioData.shareAssets) expect(a.variants.length).toBeGreaterThanOrEqual(2);
  });
});

/* ── Round 3 ───────────────────────────────────────────────────────────── */

describe("dealSplit", () => {
  it("splits gross into a fee and a remainder that add back exactly", () => {
    for (const gross of [0, 1, 99, 12345, 5400000, 24000000]) {
      for (const pct of [0, 5, 12.5, 100]) {
        const s = dealSplit(gross, pct);
        expect(s.platformCents + s.showCents).toBe(s.grossCents);
        expect(s.platformCents).toBeGreaterThanOrEqual(0);
        expect(s.showCents).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("takes the stated percentage", () => {
    expect(dealSplit(24000000, 5)).toEqual({
      grossCents: 24000000, platformCents: 1200000, showCents: 22800000,
    });
    expect(dealSplit(5400000, 5).platformCents).toBe(270000);
  });

  it("clamps a nonsense percentage rather than inventing money", () => {
    expect(dealSplit(10000, 500).showCents).toBe(0);
    expect(dealSplit(10000, -20).platformCents).toBe(0);
    expect(dealSplit(-500, 5).grossCents).toBe(0);
  });
});

describe("surfaceKind", () => {
  it("separates the show page from a named campaign", () => {
    expect(surfaceKind("Podcast page")).toBe("podcast");
    expect(surfaceKind("Mark Suster")).toBe("nomination");
  });
});

describe("sortSponsors", () => {
  const sponsor = (over: Partial<Sponsor>): Sponsor => ({
    id: "sp", name: "Brand", category: "Cat", since: "2025", logoSrc: null, isReal: false,
    status: "active", surfaces: [], notes: null,
    relationship: { supported: [], considering: [], invited: [] },
    deal: null, ...over,
  });

  it("puts signed first, wanted next, finished last", () => {
    const rows = [
      sponsor({ id: "c", status: "ended" }),
      sponsor({ id: "b", status: "desired" }),
      sponsor({ id: "a", status: "active" }),
    ];
    expect(sortSponsors(rows).map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("ranks equal standing by money, then by id so the order cannot churn", () => {
    const rows = [
      sponsor({ id: "small", deal: { startedOn: "x", lengthLabel: "y", endedOn: null, grossCents: 100, feePct: 5 } }),
      sponsor({ id: "big", deal: { startedOn: "x", lengthLabel: "y", endedOn: null, grossCents: 900, feePct: 5 } }),
      sponsor({ id: "aaa" }),
      sponsor({ id: "zzz" }),
    ];
    expect(sortSponsors(rows).map((s) => s.id)).toEqual(["big", "small", "aaa", "zzz"]);
  });
});

describe("rankZeitgeist", () => {
  const item = (id: string, relevance: number): ZeitgeistItem => ({
    id, kind: "event", headline: id, summary: "", whyRelevant: "", relevance,
    timeliness: "", actions: [],
  });

  it("puts the most relevant first and breaks ties on id", () => {
    const out = rankZeitgeist([item("b", 50), item("c", 90), item("a", 50)]);
    expect(out.map((z) => z.id)).toEqual(["c", "a", "b"]);
  });

  it("leaves the input alone", () => {
    const input = [item("b", 10), item("a", 20)];
    rankZeitgeist(input);
    expect(input.map((z) => z.id)).toEqual(["b", "a"]);
  });
});

describe("overviewBlocks", () => {
  it("leads a smaller show with reach and zeitgeist, not with the feed", () => {
    const small = overviewBlocks("smaller");
    const full = overviewBlocks("default");
    expect(small[0]).toBe("stats");
    expect(small[1]).toBe("focus");
    expect(small.indexOf("zeitgeist")).toBeLessThan(small.indexOf("activity"));
    expect(full).not.toContain("zeitgeist");
    // The feed is folded away, never dropped: in the full read it lives inside
    // the focus block, and in the smaller one it has a block of its own.
    expect(full).not.toContain("activity");
    expect(small).toContain("activity");
  });

  it("keeps setup last and the stat rail first in both", () => {
    for (const mode of ["default", "smaller"] as const) {
      const blocks = overviewBlocks(mode);
      expect(blocks[0]).toBe("stats");
      expect(blocks[blocks.length - 1]).toBe("setup");
      expect(new Set(blocks).size).toBe(blocks.length);
      expect(blocks).toContain("focus");
      expect(blocks).toContain("impressions");
    }
  });
});

describe("reachGuestPicks", () => {
  it("ranks by heat, caps the list and annotates platform-wide demand", () => {
    const picks = reachGuestPicks(studioData.suggestedGuests, studioData.hotGuests, 3);
    expect(picks).toHaveLength(3);
    expect(picks.map((p) => p.heat)).toEqual([...picks.map((p) => p.heat)].sort((a, b) => b - a));
    const johnson = picks.find((p) => p.name === "Sam Altman");
    expect(johnson?.platformVotes).toBe(
      studioData.hotGuests.find((h) => h.name === "Sam Altman")?.votes
    );
  });

  it("leaves platformVotes null for a name only this show wants", () => {
    const picks = reachGuestPicks(studioData.suggestedGuests, [], 2);
    for (const p of picks) expect(p.platformVotes).toBeNull();
  });
});

describe("averageCampaignPageViews", () => {
  it("averages the real rows and survives an empty list", () => {
    expect(averageCampaignPageViews([])).toBe(0);
    const avg = averageCampaignPageViews(studioData.campaigns);
    const total = studioData.campaigns.reduce((n, c) => n + c.pageViews, 0);
    expect(avg).toBe(Math.round(total / studioData.campaigns.length));
  });
});

describe("studio settings", () => {
  it("gives every switch a default and unique ids across all groups", () => {
    const ids = STUDIO_SETTING_GROUPS.flatMap((g) => g.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
    const defaults = defaultStudioSettings();
    expect(Object.keys(defaults).sort()).toEqual([...ids].sort());
    for (const g of STUDIO_SETTING_GROUPS) {
      for (const i of g.items) expect(defaults[i.id]).toBe(i.defaultOn);
    }
  });

  it("ships with both states present, so neither switch position is unseen", () => {
    const values = Object.values(defaultStudioSettings());
    expect(values).toContain(true);
    expect(values).toContain(false);
  });
});

describe("searchStudio", () => {
  const index = {
    guests: studioData.guests,
    fans: studioData.fans,
    topics: studioData.topics,
    episodes: studioData.episodes,
    sponsors: studioData.sponsors,
  };

  it("says nothing until there is something to say", () => {
    expect(searchStudio("", index)).toEqual([]);
    expect(searchStudio(" a ", index)).toEqual([]);
  });

  it("finds a guest, a sponsor and a fan by name", () => {
    const guest = searchStudio("Suster", index);
    expect(guest.some((g) => g.id === "guests")).toBe(true);
    expect(searchStudio("Rivian", index).some((g) => g.id === "sponsors")).toBe(true);
    expect(searchStudio("Renata", index).some((g) => g.id === "fans")).toBe(true);
  });

  it("drops empty groups rather than printing a zero", () => {
    for (const g of searchStudio("Rivian", index)) expect(g.hits.length).toBeGreaterThan(0);
  });

  it("caps each group", () => {
    for (const g of searchStudio("a", { ...index }, 2)) expect(g.hits.length).toBeLessThanOrEqual(2);
    for (const g of searchStudio("e", index)) expect(g.hits.length).toBeLessThanOrEqual(SEARCH_GROUP_LIMIT);
  });

  it("never offers the anonymous aggregate, which has no drawer to open", () => {
    const groups = searchStudio("anonymous", index);
    const fans = groups.find((g) => g.id === "fans");
    expect(fans).toBeUndefined();
  });

  it("carries the row's own id, so a hit opens the row and not just the tab", () => {
    const hit = searchStudio("Suster", index).find((g) => g.id === "guests")?.hits[0];
    expect(hit?.targetId).toBe(studioData.guests.find((g) => g.name === "Mark Suster")?.id);
    expect(hit?.tab).toBe("guests");
  });

  it("counts what it found", () => {
    const groups = searchStudio("Suster", index);
    expect(countHits(groups)).toBe(groups.reduce((n, g) => n + g.hits.length, 0));
    expect(countHits([])).toBe(0);
  });

  it("has rows behind every recommended search", () => {
    for (const q of RECOMMENDED_SEARCHES) {
      expect(countHits(searchStudio(q, index))).toBeGreaterThan(0);
    }
  });
});

describe("pushRecentSearch", () => {
  it("keeps newest first, without duplicates, capped", () => {
    let list: string[] = [];
    for (const q of ["a", "b", "c", "d", "e", "f", "g"]) list = pushRecentSearch(list, q);
    expect(list).toHaveLength(RECENT_SEARCH_CAP);
    expect(list[0]).toBe("g");
    list = pushRecentSearch(list, "D");
    expect(list[0]).toBe("D");
    expect(list.filter((q) => q.toLowerCase() === "d")).toHaveLength(1);
  });

  it("ignores an empty query", () => {
    expect(pushRecentSearch(["a"], "   ")).toEqual(["a"]);
  });
});

describe("answerStudioQuestion", () => {
  const ask = (q: string) => answerStudioQuestion(q, studioData, studioData.guests);

  it("answers every question it offers, off the studio's own rows", () => {
    for (const q of VOICE_QUESTIONS) {
      const a = ask(q.question);
      expect(a.id).toBe(q.id);
      expect(a.answer.length).toBeGreaterThan(20);
    }
  });

  it("reads back the real pledged total and backer count", () => {
    const a = ask("How much is pledged?");
    expect(a.answer).toContain(formatUsd(studioData.pledges.committedCents));
    expect(a.answer).toContain(formatCount(studioData.pledges.backers));
    expect(a.answer).toContain(formatUsd(studioData.pledges.releasedCents));
    expect(a.tab).toBe("pledges");
  });

  it("names the most-voted request nobody has written to yet", () => {
    const expected = [...studioData.guests]
      .filter((g) => g.status === "new")
      .sort((a, b) => b.votes - a.votes)[0];
    const a = ask("who should I reach out to next");
    expect(a.answer).toContain(expected?.name ?? "");
    expect(a.answer).toContain(formatCount(expected?.votes ?? -1));
  });

  it("quotes this week off the 7 day window", () => {
    const a = ask("what changed this week");
    expect(a.answer).toContain(formatCount(studioData.stats["7d"].votes));
    expect(a.answer).toContain(formatUsd(studioData.stats["7d"].pledgedCents));
  });

  it("adds sponsorship up the same way the sponsor cards split it", () => {
    const withDeals = studioData.sponsors.filter((s) => s.deal);
    const gross = withDeals.reduce((n, s) => n + (s.deal?.grossCents ?? 0), 0);
    const kept = withDeals.reduce(
      (n, s) => n + dealSplit(s.deal?.grossCents ?? 0, s.deal?.feePct ?? 0).showCents, 0
    );
    const a = ask("what are my sponsorships worth");
    expect(a.answer).toContain(formatUsd(gross));
    expect(a.answer).toContain(formatUsd(kept));
  });

  it("says what it can answer rather than guessing", () => {
    const a = ask("what is the weather");
    expect(a.id).toBe("vq-unknown");
    expect(a.tab).toBeNull();
    expect(a.answer).toContain("How much is pledged");
  });

  it("holds the platform fee at one number", () => {
    expect(PLATFORM_FEE_PCT).toBe(5);
  });
});

describe("remainingVoiceQuestions", () => {
  it("offers every question before anything is asked", () => {
    expect(remainingVoiceQuestions([])).toEqual(VOICE_QUESTIONS);
  });

  it("retires a chip once its answer is in the thread", () => {
    const first = VOICE_QUESTIONS[0]!;
    const left = remainingVoiceQuestions([first.id]);
    expect(left).toHaveLength(VOICE_QUESTIONS.length - 1);
    expect(left.map((q) => q.id)).not.toContain(first.id);
  });

  it("retires by ANSWER id, so a typed rephrasing kills the chip it repeats", () => {
    // This is the whole reason it keys on id: typing "how much money" resolves
    // to vq-pledged, and leaving "How much is pledged?" on offer afterwards
    // invites the user to re-ask what they just asked.
    const a = answerStudioQuestion("how much money", studioData, studioData.guests);
    expect(a.id).toBe("vq-pledged");
    expect(remainingVoiceQuestions([a.id]).map((q) => q.id)).not.toContain("vq-pledged");
  });

  it("ignores an unmatched question rather than emptying the row", () => {
    // An unrecognised phrasing answers vq-unknown, which is not a chip; it must
    // not silently retire one.
    const a = answerStudioQuestion("what is the weather", studioData, studioData.guests);
    expect(remainingVoiceQuestions([a.id])).toEqual(VOICE_QUESTIONS);
  });
});

/**
 * The four search boxes share one resolver, so what is tested here is the
 * CONTRACT the four rule tables have to keep: a negation must sit above the
 * phrase it negates, and an unrecognised phrasing must fall through to a plain
 * text search rather than resolving to something confidently wrong.
 */
describe("resolveQuery", () => {
  const rules = [
    { test: /\bnot\s+red\b/i, filter: "blue" as const, interpreted: "Blue" },
    { test: /\bred\b/i, filter: "red" as const, interpreted: "Red" },
  ];

  it("is empty for an empty box", () => {
    expect(resolveQuery(rules, "   ")).toEqual({ filter: null, text: "", interpreted: null });
  });

  it("takes the first matching rule, so negations above their own phrase win", () => {
    expect(resolveQuery(rules, "show me the not red ones").filter).toBe("blue");
    expect(resolveQuery(rules, "show me the red ones").filter).toBe("red");
  });

  it("keeps an uninterpreted phrase as free text", () => {
    const q = resolveQuery(rules, "attia");
    expect(q.filter).toBeNull();
    expect(q.text).toBe("attia");
    expect(q.interpreted).toBeNull();
  });

  it("drops the text once a filter is understood, so both never narrow at once", () => {
    expect(resolveQuery(rules, "who is red").text).toBe("");
  });
});

describe("fan search", () => {
  const rows = [
    fan({ id: "a", name: "Nina Alvarez", handle: "@nina", pledgesCents: 5000 }),
    fan({ id: "b", name: "Theo Marsh", handle: "@theo", shares: 4 }),
    fan({ id: "c", name: "Anonymous supporters", handle: null, votes: 900, isAnonymous: true }),
  ];

  it("reads the phrasings its chips offer", () => {
    expect(resolveFanQuery("who pledged").filter).toBe("pledged");
    expect(resolveFanQuery("who shares the most").filter).toBe("sharers");
    expect(resolveFanQuery("who brought people in").filter).toBe("referrers");
    expect(resolveFanQuery("nina").filter).toBeNull();
  });

  it("never answers a question about a person with the anonymous bucket", () => {
    expect(matchesFan(rows[2]!, "all")).toBe(true);
    expect(matchesFan(rows[2]!, "pledged")).toBe(false);
    expect(searchFans(rows, resolveFanQuery("who pledged")).map((f) => f.id)).toEqual(["a"]);
  });

  it("searches names and handles, and NOT the email column", () => {
    expect(searchFans(rows, resolveFanQuery("marsh")).map((f) => f.id)).toEqual(["b"]);
    expect(searchFans(rows, resolveFanQuery("@nina")).map((f) => f.id)).toEqual(["a"]);
    expect(searchFans(rows, resolveFanQuery("nina@example.com")).length).toBe(0);
  });
});

describe("topic query", () => {
  const t = (over: Partial<TopicRow>): TopicRow => ({
    id: "t1", type: "question", text: "q", guestName: null,
    target: { kind: "host", name: null }, upvotes: 0, comments: 0,
    voters: [], discussion: [], state: "normal", ...over,
  });

  it("puts 'still needs an answer' above 'answered'", () => {
    expect(resolveTopicQuery("what still needs an answer").filter).toBe("unanswered");
    expect(resolveTopicQuery("unanswered questions").filter).toBe("unanswered");
    expect(resolveTopicQuery("what have I answered").filter).toBe("answered");
  });

  it("counts anything not answered as unanswered, hidden rows excepted", () => {
    expect(matchesTopicState(t({ state: "normal" }), "unanswered")).toBe(true);
    expect(matchesTopicState(t({ state: "featured" }), "unanswered")).toBe(true);
    expect(matchesTopicState(t({ state: "answered" }), "unanswered")).toBe(false);
    expect(matchesTopicState(t({ state: "hidden" }), "unanswered")).toBe(false);
  });

  it("keeps hidden topics behind their own pill", () => {
    expect(matchesTopicState(t({ state: "hidden" }), "all")).toBe(false);
    expect(matchesTopicState(t({ state: "hidden" }), "hidden")).toBe(true);
  });
});

describe("episode query", () => {
  const ep = (over: Partial<EpisodeRow>): EpisodeRow => ({
    id: "e1", title: "Building in LA", dateLabel: "12 Jun 2026", duration: "42 min",
    guestName: null, guestProfileUrl: null, artworkUrl: "", listenUrl: "",
    takeaways: 0, chapters: 0, transcribed: false, featured: false, hidden: false, ...over,
  });

  it("puts 'needs a transcript' above 'transcribed'", () => {
    expect(resolveEpisodeQuery("what still needs a transcript").filter).toBe("untranscribed");
    expect(resolveEpisodeQuery("episodes without a transcript").filter).toBe("untranscribed");
    expect(resolveEpisodeQuery("what is transcribed").filter).toBe("transcribed");
  });

  it("filters on what the row actually carries", () => {
    expect(matchesEpisode(ep({ guestName: "Mark Suster" }), "guest")).toBe(true);
    expect(matchesEpisode(ep({}), "guest")).toBe(false);
    expect(matchesEpisode(ep({ transcribed: false }), "untranscribed")).toBe(true);
    expect(matchesEpisode(ep({ hidden: true }), "all")).toBe(false);
    expect(matchesEpisode(ep({ hidden: true }), "hidden")).toBe(true);
  });

  it("searches the title, the guest and the date", () => {
    const rows = [ep({ id: "a", title: "Building in LA" }), ep({ id: "b", title: "Other", guestName: "Mark Suster" })];
    expect(searchEpisodes(rows, resolveEpisodeQuery("building")).map((e) => e.id)).toEqual(["a"]);
    expect(searchEpisodes(rows, resolveEpisodeQuery("suster")).map((e) => e.id)).toEqual(["b"]);
    expect(searchEpisodes(rows, resolveEpisodeQuery("12 jun")).length).toBe(2);
  });
});

describe("widgetTraffic", () => {
  const g = (id: string, votes: number, widget: number): GuestRequest => ({
    id, name: `Guest ${id}`, handle: null, imageUrl: null, bio: "", votes,
    votesThisWeek: 0, votesTrend: [], questionsTrend: [], status: "new",
    topQuestions: [], topVoters: [], dossier: null, appearances: [],
    nominationUrl: "", isReal: false,
    voteSources: [
      { label: WIDGET_SOURCE_LABEL, votes: widget },
      { label: "Your dLogos page", votes: votes - widget },
    ],
  });

  it("adds only the widget's own channel, biggest first", () => {
    const t = widgetTraffic([g("a", 100, 10), g("b", 100, 40)]);
    expect(t.votes).toBe(50);
    expect(t.totalVotes).toBe(200);
    expect(t.sharePct).toBe(25);
    expect(t.byGuest.map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("leaves out requests the widget never reached", () => {
    expect(widgetTraffic([g("a", 100, 0), g("b", 50, 5)]).byGuest.map((r) => r.id)).toEqual(["b"]);
  });

  it("reports zero rather than NaN on an empty board", () => {
    expect(widgetTraffic([])).toEqual({ votes: 0, totalVotes: 0, sharePct: 0, byGuest: [] });
  });
});

describe("partner org label", () => {
  it("names every organisation when they all fit", () => {
    expect(partnerOrgLabel(["NAMI", "Crisis Text Line"])).toBe("NAMI, Crisis Text Line");
  });

  it("counts the ones it cannot name rather than truncating a name", () => {
    const label = partnerOrgLabel([
      "Electronic Frontier Foundation",
      "Freedom of the Press Foundation",
    ]);
    expect(label).toBe("Electronic Frontier Foundation and 1 more");
    // The whole point: no name is ever half-rendered.
    expect(label).not.toMatch(/Freedom of the Press$/);
  });

  it("always names at least one, however long that one is", () => {
    const long = "Machine Intelligence Research Institute for Very Long Names";
    expect(partnerOrgLabel([long, "Second"])).toBe(`${long} and 1 more`);
  });

  it("says nothing for an empty list", () => {
    expect(partnerOrgLabel([])).toBe("");
  });

  it("keeps every real cause inside the budget, counting the suffix", () => {
    // The suffix is deliberately outside the budget check in the helper, so
    // this pins the ACTUAL rendered length against the real data rather than
    // the intermediate the helper measures.
    for (const c of studioData.causes) {
      const label = partnerOrgLabel(c.orgs.map((o) => o.name));
      expect(label.length).toBeLessThanOrEqual(PARTNER_LABEL_BUDGET + " and 9 more".length);
    }
  });
});
