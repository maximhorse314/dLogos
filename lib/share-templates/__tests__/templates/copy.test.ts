import {
  compactCount,
  crossedMilestone,
  formatCount,
  hexChipLabel,
  sanitizeDescriptor,
  journeyEarlierNote,
  DESCRIPTOR_MAX_CHARS,
  heroCount,
  initialsOf,
  leaderLine,
  milestoneChip,
  milestoneLine,
  momentumFoot,
  momentumHero,
  momentumSingleShow,
  momentumUnit,
  nextMilestone,
  nextRungLine,
  nominationHeadline,
  plural,
  pluralWord,
  podcastFacts,
  podcastHeadline,
  segmentsText,
  speakerFacts,
  speakerHeadline,
  windowLabel,
  CTA_VOTE,
  CTA_MAKE_IT_HAPPEN,
  CTA_NOMINATE,
  EMPTY_BOARD,
  NO_OPEN_NOMINATIONS,
  SITE_LABEL,
  SMALL_COUNT_FLOOR,
  leaderboardTitle,
  CATALYST_EYEBROW,
  CTA_WATCH,
  JOURNEY_MIN_SHOWS,
  JOURNEY_NEXT_LABEL,
  confirmedDateLine,
  invitationHeadline,
  journeyHeadline,
  journeySub,
  pairLine,
  questionSubject,
  questionWantLine,
  quoted,
  videoByLine,
  videoLine,
  voicesAttribution,
} from "../../shared/copy";
import { initialsOf as registerInitialsOf } from "@/components/explore-delphi/exploreLogic";
import { PROD_SNAPSHOT } from "../../fixtures/prodSnapshot";

const saylor = { name: "Michael Saylor", imageUrl: null };
const jre = { name: "The Joe Rogan Experience", imageUrl: null };
const dwarkesh = { name: "Dwarkesh Podcast", imageUrl: null };
const LONG_NAME = "Maximilian Alexander von Habsburg-Lothringen II"; // 47 chars

describe("counts and units", () => {
  it("formats with en-US grouping", () => {
    expect(formatCount(1186)).toBe("1,186");
    expect(formatCount(333)).toBe("333");
    expect(formatCount(1234567)).toBe("1,234,567");
  });

  it("has ONE plural rule and composes the numeral onto it", () => {
    expect(pluralWord(1, "vote")).toBe("vote");
    expect(pluralWord(0, "vote")).toBe("votes");
    expect(pluralWord(2, "Recent voter")).toBe("Recent voters");
    expect(plural(1, "vote")).toBe("1 vote");
    expect(plural(0, "vote")).toBe("0 votes");
    expect(plural(1186, "vote")).toBe("1,186 votes");
    expect(plural(7, "show")).toBe("7 shows");
  });

  it("names the rolling window, never a calendar week", () => {
    expect(windowLabel(7)).toBe("in the last 7 days");
    expect(windowLabel(1)).toBe("in the last 1 day");
    expect(windowLabel(90)).toBe("in the last 90 days");
  });

  it("hides a hero numeral below the small-count floor and never invents one", () => {
    expect(SMALL_COUNT_FLOOR).toBe(10);
    expect(heroCount(null)).toBeNull();
    expect(heroCount(2)).toBeNull();
    expect(heroCount(9)).toBeNull();
    expect(heroCount(10)).toBe(10);
    expect(heroCount(333)).toBe(333);
  });
});

describe("milestone ladder", () => {
  it("finds the rung crossed and the next one", () => {
    expect(crossedMilestone(333)).toBe(300);
    expect(nextMilestone(333)).toBe(500);
    expect(crossedMilestone(4)).toBeNull();
    expect(nextMilestone(4)).toBe(5);
    expect(crossedMilestone(1000)).toBe(1000);
    expect(nextMilestone(10000)).toBeNull();
  });

  it("chip is 'Milestone' only AT a rung, a fact past it, none below the first, no next line past the last", () => {
    expect(milestoneChip(4)).toBeNull();
    expect(milestoneChip(null)).toBeNull();
    expect(milestoneChip(300)).toBe("Milestone");
    expect(milestoneChip(1000)).toBe("Milestone");
    expect(milestoneChip(333)).toBe("Past 300 votes");
    expect(milestoneChip(347)).toBe("Past 300 votes");
    expect(milestoneChip(1040)).toBe("Past 1,000 votes");
    // The chip never restates the numeral beside it: at the rung it carries no
    // figure, off it the rung is strictly below the count.
    for (const v of [5, 10, 299, 300, 347, 1040, 12345]) expect(milestoneChip(v)).not.toBe(formatCount(v));
    expect(nextRungLine(333)).toBe("Next: 500 votes");
    expect(nextRungLine(10000)).toBeNull();
    expect(nextRungLine(null)).toBeNull();
  });
});

describe("initials: the register's rule, one source", () => {
  it("is the delphi register's initialsOf (strip a leading The, first two words)", () => {
    expect(initialsOf).toBe(registerInitialsOf);
    // The four sample names from the review, pinned against the register.
    for (const name of ["The Joe Rogan Experience", "Jamie Lee Curtis", "Dwarkesh Podcast", "Alexandria Ocasio-Cortez"]) {
      expect(initialsOf(name)).toBe(registerInitialsOf(name));
    }
    expect(initialsOf("The Joe Rogan Experience")).toBe("JR");
    expect(initialsOf("Jamie Lee Curtis")).toBe("JL");
    expect(initialsOf("Dwarkesh Podcast")).toBe("DP");
    expect(initialsOf("Alexandria Ocasio-Cortez")).toBe("AO");
    expect(initialsOf("The Diary Of A CEO with Steven Bartlett")).toBe("DO");
    expect(initialsOf("ankit")).toBe("A");
  });
});

describe("headlines", () => {
  it("names guest as a person and show as a show; no terminal punctuation on the imperative", () => {
    const segs = nominationHeadline({ guest: saylor, podcast: jre });
    expect(segmentsText(segs)).toBe("Get Michael Saylor on The Joe Rogan Experience");
    expect(segs.find((s) => s.text === "Michael Saylor")?.tone).toBe("person");
    expect(segs.find((s) => s.text === "The Joe Rogan Experience")?.tone).toBe("show");
  });

  it("asks the reader directly on the podcast card: the one headline that ends in ?", () => {
    expect(segmentsText(podcastHeadline({ podcast: jre }))).toBe("Who do you want on The Joe Rogan Experience?");
  });

  it("a showsCount of 1 with no row to name falls to the question, never 'on 1 show' (NEW-3)", () => {
    expect(segmentsText(speakerHeadline({ speaker: saylor, showsCount: 1, topShows: [] }))).toBe("Where do fans want Michael Saylor?");
  });

  it("states the show count above one, names the show at one, asks when unknown; no period", () => {
    // The count binds to its unit with a NBSP so a wrap never leaves "7" alone at a line end.
    expect(segmentsText(speakerHeadline({ speaker: saylor, showsCount: 7, topShows: [] }))).toBe("Fans want Michael Saylor on 7 shows");
    const one = speakerHeadline({ speaker: saylor, showsCount: 1, topShows: [{ show: dwarkesh, votes: 2 }] });
    expect(segmentsText(one)).toBe("Fans want Michael Saylor on Dwarkesh Podcast");
    expect(one.find((s) => s.text === "Dwarkesh Podcast")?.tone).toBe("show");
    expect(segmentsText(speakerHeadline({ speaker: saylor, showsCount: null, topShows: [] }))).toBe("Where do fans want Michael Saylor?");
    expect(segmentsText(speakerHeadline({ speaker: saylor, showsCount: 0, topShows: [] }))).toBe("Where do fans want Michael Saylor?");
    for (const segs of [
      speakerHeadline({ speaker: saylor, showsCount: 7, topShows: [] }),
      speakerHeadline({ speaker: saylor, showsCount: 1, topShows: [{ show: dwarkesh, votes: 2 }] }),
    ]) {
      expect(segmentsText(segs)).not.toMatch(/\.$/);
      expect(segmentsText(segs)).not.toMatch(/1 show/);
    }
  });

  it("carries the milestone line's names in their inks and pluralises the unit", () => {
    const segs = milestoneLine({ guest: saylor, podcast: jre, votes: 333 });
    expect(segmentsText(segs)).toBe("votes for Michael Saylor on The Joe Rogan Experience");
    expect(segmentsText(milestoneLine({ guest: saylor, podcast: jre, votes: 1 }))).toBe("vote for Michael Saylor on The Joe Rogan Experience");
  });
});

describe("the leader line keeps the fact and hands the name to the draw", () => {
  it("leads with at two or more, a plain count at one, nothing at none", () => {
    expect(leaderLine([{ name: "Richard Heart", votes: 1186 }, { name: "Lily Tang Williams", votes: 890 }])).toEqual({ name: "Richard Heart", tail: " leads with 1,186 votes" });
    expect(leaderLine([{ name: "Alexandria Ocasio-Cortez", votes: 2 }])).toEqual({ name: "Alexandria Ocasio-Cortez", tail: " · 2 votes" });
    expect(leaderLine([{ name: "Someone", votes: 1 }])).toEqual({ name: "Someone", tail: " · 1 vote" });
    expect(leaderLine([])).toBeNull();
  });

  it("the 47-char name is the name part, so an ellipsis can never reach the count", () => {
    const line = leaderLine([{ name: LONG_NAME, votes: 1003 }, { name: "x", votes: 1 }]);
    expect(line?.name).toBe(LONG_NAME);
    expect(line?.tail).toBe(" leads with 1,003 votes");
  });
});

describe("facts drop what is unknown, never print 0 for it", () => {
  it("podcast facts, and an empty board says only that", () => {
    expect(podcastFacts({ nominationsCount: 218, votesTotal: 3107 })).toBe("218 guests nominated · 3,107 votes");
    expect(podcastFacts({ nominationsCount: 218, votesTotal: null })).toBe("218 guests nominated");
    expect(podcastFacts({ nominationsCount: null, votesTotal: 3107 })).toBe("3,107 votes");
    expect(podcastFacts({ nominationsCount: null, votesTotal: null })).toBeNull();
    expect(podcastFacts({ nominationsCount: 0, votesTotal: 0 })).toBe(EMPTY_BOARD);
    expect(podcastFacts({ nominationsCount: 0, votesTotal: null })).toBe("No guests nominated yet.");
    expect(podcastFacts({ nominationsCount: 1, votesTotal: 1 })).toBe("1 guest nominated · 1 vote");
  });

  it("speaker facts never repeat the show count the headline carries, and never print a zero", () => {
    expect(speakerFacts({ showsCount: 7, votesTotal: 403 })).toBe("403 votes");
    expect(speakerFacts({ showsCount: 7, votesTotal: 1 })).toBe("1 vote");
    expect(speakerFacts({ showsCount: 7, votesTotal: null })).toBeNull();
    // The podcastFacts zero rule: no open nominations says only that (NEW-2).
    expect(speakerFacts({ showsCount: 0, votesTotal: 0 })).toBe(NO_OPEN_NOMINATIONS);
    expect(speakerFacts({ showsCount: 0, votesTotal: null })).toBe(NO_OPEN_NOMINATIONS);
    expect(speakerFacts({ showsCount: null, votesTotal: 0 })).toBeNull();
  });

  it("momentum lines", () => {
    expect(momentumHero({ votesInWindow: 1208 })).toBe("+1,208");
    expect(momentumHero({ votesInWindow: 0 })).toBe("+0");
    expect(momentumHero({ votesInWindow: null })).toBeNull();
    expect(momentumUnit({ windowDays: 90 })).toBe("votes in the last 90 days");
    expect(momentumFoot({ votesTotal: 1275, showsCount: 7 })).toBe("1,275 votes all time across 7 shows");
    expect(momentumFoot({ votesTotal: null, showsCount: 7 })).toBeNull();
    expect(momentumFoot({ votesTotal: 1040, showsCount: 1 })).toBe("1,040 votes all time");
    expect(momentumFoot({ votesTotal: 12, showsCount: null })).toBe("12 votes all time");
    const single = momentumSingleShow({ show: jre, votes: 67 });
    expect(segmentsText(single)).toBe("67 votes on The Joe Rogan Experience");
    expect(single[1].tone).toBe("show");
    expect(segmentsText(momentumSingleShow({ show: jre, votes: 1 }))).toBe("1 vote on The Joe Rogan Experience");
  });
});

describe("register (docs/german-copy.md)", () => {
  const everyString: string[] = [
    segmentsText(nominationHeadline({ guest: saylor, podcast: jre })),
    segmentsText(milestoneLine({ guest: saylor, podcast: jre, votes: 333 })),
    segmentsText(podcastHeadline({ podcast: jre })),
    segmentsText(speakerHeadline({ speaker: saylor, showsCount: 7, topShows: [] })),
    segmentsText(speakerHeadline({ speaker: saylor, showsCount: 1, topShows: [{ show: dwarkesh, votes: 2 }] })),
    segmentsText(speakerHeadline({ speaker: saylor, showsCount: null, topShows: [] })),
    milestoneChip(333) ?? "",
    nextRungLine(333) ?? "",
    podcastFacts({ nominationsCount: 218, votesTotal: 3107 }) ?? "",
    speakerFacts({ showsCount: 7, votesTotal: 403 }) ?? "",
    speakerFacts({ showsCount: 0, votesTotal: 0 }) ?? "",
    milestoneChip(347) ?? "",
    momentumUnit({ windowDays: 90 }),
    momentumFoot({ votesTotal: 1275, showsCount: 7 }) ?? "",
    segmentsText(momentumSingleShow({ show: jre, votes: 67 })),
    leaderboardTitle(),
    EMPTY_BOARD,
    NO_OPEN_NOMINATIONS,
    CTA_VOTE,
    CTA_MAKE_IT_HAPPEN,
    CTA_NOMINATE,
    CTA_WATCH,
    SITE_LABEL,
    // Wave 3: the inventory families.
    segmentsText(voicesAttribution({ guest: saylor, podcast: jre })),
    questionWantLine(3) ?? "",
    questionWantLine(1) ?? "",
    segmentsText(questionSubject({ guest: saylor, podcast: jre })),
    CATALYST_EYEBROW,
    confirmedDateLine("2026-09-04") ?? "",
    segmentsText(pairLine({ guest: saylor, podcast: jre })),
    segmentsText(invitationHeadline({ guest: saylor, podcast: jre })),
    segmentsText(videoLine({ guest: saylor, podcast: jre })),
    videoByLine("Priya Natarajan") ?? "",
    segmentsText(journeyHeadline({ guest: saylor })),
    segmentsText(journeySub({ podcast: jre, priorShows: [dwarkesh, dwarkesh, dwarkesh] })),
    JOURNEY_NEXT_LABEL,
  ];

  it("has no em dashes, no exclamation marks, no hype", () => {
    for (const s of everyString) {
      expect(s).not.toMatch(/—/);
      expect(s).not.toMatch(/!/);
      expect(s).not.toMatch(/\b(amazing|incredible|seamless|powerful|exciting|revolutionary|just|simply)\b/i);
    }
  });

  it("uses one term per concept: votes, shows, guests nominated", () => {
    const joined = everyString.join(" ");
    expect(joined).not.toMatch(/\bsignatures?\b/i);
    expect(joined).not.toMatch(/\bsupporters?\b/i);
    expect(joined).not.toMatch(/\bpodcasts\b/);
  });

  it("ends a headline in punctuation only when it is a real question", () => {
    const headlines = [
      segmentsText(nominationHeadline({ guest: saylor, podcast: jre })),
      segmentsText(speakerHeadline({ speaker: saylor, showsCount: 7, topShows: [] })),
      segmentsText(milestoneLine({ guest: saylor, podcast: jre, votes: 333 })),
    ];
    for (const h of headlines) expect(h).not.toMatch(/[.?!]$/);
    expect(segmentsText(podcastHeadline({ podcast: jre }))).toMatch(/\?$/);
  });

  it("never prints '1 votes' anywhere a family sets a count", () => {
    const ones = [
      milestoneLine({ guest: saylor, podcast: jre, votes: 1 }),
      momentumSingleShow({ show: jre, votes: 1 }),
      speakerHeadline({ speaker: saylor, showsCount: 1, topShows: [{ show: dwarkesh, votes: 1 }] }),
    ].map(segmentsText);
    ones.push(podcastFacts({ nominationsCount: 1, votesTotal: 1 }) ?? "", speakerFacts({ showsCount: 7, votesTotal: 1 }) ?? "", leaderLine([{ name: "x", votes: 1 }])?.tail ?? "", nextRungLine(0) ?? "");
    ones.push(segmentsText(speakerHeadline({ speaker: saylor, showsCount: 1, topShows: [] })), milestoneChip(6) ?? "");
    ones.push(momentumFoot({ votesTotal: 1, showsCount: 1 }) ?? "");
    for (const s of ones) {
      expect(s).not.toMatch(/\b1 (votes|guests|shows|days)\b/);
      expect(s).not.toMatch(/across 1 show|on 1 show/);
    }
  });
});

describe("the inventory families' copy (wave 3)", () => {
  it("want line: numeral with its unit, the verb agreeing; null when unknown or zero", () => {
    expect(questionWantLine(3)).toBe("3 fans want this asked");
    expect(questionWantLine(12345)).toBe("12,345 fans want this asked");
    expect(questionWantLine(1)).toBe("1 fan wants this asked");
    expect(questionWantLine(0)).toBeNull();
    expect(questionWantLine(null)).toBeNull();
  });

  it("confirmed: the fact and its date, en-US, UTC-stable; no date, no line", () => {
    expect(confirmedDateLine("2026-09-04")).toBe("Confirmed. September 4, 2026.");
    expect(confirmedDateLine("2026-01-31")).toBe("Confirmed. January 31, 2026.");
    expect(confirmedDateLine(null)).toBeNull();
    expect(confirmedDateLine("not a date")).toBeNull();
  });

  it("quotes render verbatim inside typographic marks, trimmed only", () => {
    expect(quoted("  would love to see it ")).toBe("\u201Cwould love to see it\u201D");
  });

  it("the invitation is the one nomination headline that is a question", () => {
    expect(segmentsText(invitationHeadline({ guest: saylor, podcast: jre }))).toBe("Should Michael Saylor go on The Joe Rogan Experience?");
  });

  it("the journey states the count and the fact, and needs three chairs", () => {
    expect(JOURNEY_MIN_SHOWS).toBe(3);
    expect(segmentsText(journeySub({ podcast: jre, priorShows: [dwarkesh, dwarkesh, dwarkesh] }))).toBe(
      "3 shows so far. The Joe Rogan Experience has not asked yet.",
    );
    expect(segmentsText(journeyHeadline({ guest: saylor }))).toBe("Michael Saylor has already sat in every other chair.");
  });

  it("recorded-by needs a name", () => {
    expect(videoByLine("Priya Natarajan")).toBe("Recorded by Priya Natarajan");
    expect(videoByLine("  ")).toBeNull();
    expect(videoByLine(null)).toBeNull();
    expect(videoByLine(undefined)).toBeNull();
  });
});

describe("prod snapshot integrity", () => {
  it("carries real, mutually consistent figures", () => {
    // The pair count is the third row of the show's own top 3.
    expect(PROD_SNAPSHOT.nomination.votes).toBe(PROD_SNAPSHOT.podcast.topGuests[2].votes);
    // The speaker's top show is that same pair.
    expect(PROD_SNAPSHOT.speaker.topShows[0].votes).toBe(PROD_SNAPSHOT.nomination.votes);
    // A window never exceeds all time.
    expect(PROD_SNAPSHOT.speakerMomentum.votesInWindow).toBeLessThanOrEqual(PROD_SNAPSHOT.speakerMomentum.votesTotal ?? 0);
    expect(PROD_SNAPSHOT.saylorMomentum.votesInWindow).toBeLessThanOrEqual(PROD_SNAPSHOT.saylorMomentum.votesTotal ?? 0);
    // Rows are ranked most-first.
    const votes = PROD_SNAPSHOT.podcast.topGuests.map((t) => t.votes);
    expect([...votes].sort((a, b) => b - a)).toEqual(votes);
  });

  it("shows only real recent voters (no anonymous placeholders)", () => {
    for (const v of PROD_SNAPSHOT.nomination.recentVoters ?? []) {
      expect(v.name.toLowerCase()).not.toMatch(/anonymous|supporter/);
    }
  });
});

describe("hex chip label (review round 3, cross-cutting 1)", () => {
  it("compactCount keeps full grouping below 10,000, then steps k → M", () => {
    expect(compactCount(9999)).toBe("9,999");
    expect(compactCount(1036)).toBe("1,036");
    expect(compactCount(12341)).toBe("12.3k");
    expect(compactCount(99999)).toBe("99.9k");
    expect(compactCount(100000)).toBe("100k");
    expect(compactCount(1234567)).toBe("1.2M");
  });

  it("agrees with the hero's number format up to six glyphs: +1,036, never +1036", () => {
    expect(hexChipLabel(1036)).toBe("+1,036");
    expect(hexChipLabel(329)).toBe("+329");
    expect(hexChipLabel(1182)).toBe("+1,182");
    expect(hexChipLabel(9999)).toBe("+9,999");
  });

  it("compacts past six glyphs so the label cannot clip the hex core", () => {
    expect(hexChipLabel(12341)).toBe("+12.3k");
    expect(hexChipLabel(123456)).toBe("+123k");
    expect(hexChipLabel(1234567)).toBe("+1.2M");
    for (const n of [329, 1036, 12341, 999999, 1234567]) {
      expect(hexChipLabel(n).length).toBeLessThanOrEqual(6);
    }
  });
});

describe("sanitizeDescriptor (review round 3, C1 — the catalyst line is the CARD's copy)", () => {
  const RAW_BIO =
    "I was in the room when #Bitcoin changed the world. Fmr CoinDesk, Fmr Bitcoin Magazine. Building @BTCTreasuries. Read what I saw →…";

  it("cuts at a sentence boundary within the cap: the reviewer's own clean descriptor", () => {
    expect(sanitizeDescriptor(RAW_BIO)).toBe("I was in the room when #Bitcoin changed the world. Fmr CoinDesk, Fmr Bitcoin Magazine.");
  });

  it("register pins: no arrows, no bare URLs, no t.co pointers, no trailing ellipsis-from-source", () => {
    const raws = [
      RAW_BIO,
      "Investor, author & former Coinbase CTO",
      "All views my own → https://t.co/abc123",
      "Building the future -> www.example.com | DMs open…",
      "Read my thread... https://example.com/thread",
    ];
    for (const raw of raws) {
      const out = sanitizeDescriptor(raw);
      if (out === null) continue;
      expect(out).not.toMatch(/[→⇒➡]|->/);
      expect(out).not.toMatch(/https?:\/\//i);
      expect(out).not.toMatch(/\bt\.co\b|\bwww\./i);
      expect(out).not.toMatch(/(?:\.\.\.|…)$/);
      expect(out.length).toBeLessThanOrEqual(DESCRIPTOR_MAX_CHARS);
    }
  });

  it("passes an editorial one-liner through untouched", () => {
    expect(sanitizeDescriptor("Investor, author & former Coinbase CTO")).toBe("Investor, author & former Coinbase CTO");
  });

  it("returns null when nothing survives — the card omits the line", () => {
    expect(sanitizeDescriptor("https://t.co/abc123 →…")).toBeNull();
    expect(sanitizeDescriptor("   ")).toBeNull();
    expect(sanitizeDescriptor(null)).toBeNull();
    expect(sanitizeDescriptor(undefined)).toBeNull();
  });

  it("an over-cap first sentence falls back to its first clause, then whole words — never a mid-word cut", () => {
    const clause = "Writer of long sentences about the mechanics of monetary systems and their discontents";
    const oneSentence = `${clause}, plus other things that push this sentence far past the ninety character cap for sure.`;
    expect(sanitizeDescriptor(oneSentence)).toBe(clause);
    const noClause =
      "Writer of long sentences about the mechanics of monetary systems and their discontents and other things pushing far past ninety characters";
    const out = sanitizeDescriptor(noClause);
    expect(out).not.toBeNull();
    expect(out!.length).toBeLessThanOrEqual(DESCRIPTOR_MAX_CHARS);
    expect(noClause.startsWith(out!)).toBe(true);
    expect(noClause.charAt(out!.length)).toBe(" ");
  });
});

describe("journeyEarlierNote (review round 3, J1)", () => {
  it("states the collapsed chairs with the register's plural rule", () => {
    expect(journeyEarlierNote(2)).toBe("+2 earlier shows");
    expect(journeyEarlierNote(1)).toBe("+1 earlier show");
  });
});
