import {
  LIVE_COUNT,
  LIVE_PER_SHOW,
  LIVE_SHOWN,
  chooseQuote,
  dealSlots,
  displayQuote,
  pickComment,
  pickLive,
  pickTopTopic,
} from "../live";
import type { LiveNomination, LiveQuote } from "../types";

const QUOTE: LiveQuote = { kind: "question", text: "What breaks first?", votes: 2 };

const nomination = (guest: string, show: string, votes: number, votesThisWeek = 0, quote: LiveQuote | null = QUOTE) =>
  ({
    key: `${show}:${guest}`,
    guest,
    show,
    guestImage: null,
    showImage: null,
    href: `/podcasts/${show}/guests/${guest}`,
    votes,
    votesThisWeek,
    quote,
  }) as LiveNomination;

describe("pickTopTopic", () => {
  const row = (title: string, votes: number) => ({ title, votes });

  it("quotes the most-upvoted row, ties going to the newest (first) row, and keeps the kind", () => {
    expect(
      pickTopTopic([row("Newest question here?", 2), row("Older but loved question?", 9), row("Also loved question?", 9)], "question"),
    ).toEqual({ kind: "question", text: "Older but loved question?", votes: 9 });
    expect(pickTopTopic([row("Open source versus closed models", 4)], "topic")).toEqual({
      kind: "topic",
      text: "Open source versus closed models",
      votes: 4,
    });
  });

  it("skips rows too short or too long to quote, and collapses whitespace", () => {
    expect(pickTopTopic([row("Why?", 50), row("x".repeat(141), 40), row("  What   breaks first?  ", 1)], "question")).toEqual({
      kind: "question",
      text: "What breaks first?",
      votes: 1,
    });
  });

  it("is null when there is nothing to quote", () => {
    expect(pickTopTopic([], "question")).toBeNull();
    expect(pickTopTopic([row("", 3)], "topic")).toBeNull();
  });
});

describe("displayQuote", () => {
  it("capitalises the first letter, nothing else", () => {
    expect(displayQuote("what deal did openai have vs anthropic?")).toBe("What deal did openai have vs anthropic?");
    expect(displayQuote("  élan   vital?")).toBe("Élan vital?");
    expect(displayQuote("")).toBe("");
  });
});

describe("pickComment", () => {
  const sig = (comment: string, extra: Record<string, unknown> = {}) => ({ id: "s1", comment, isPublic: true, isFeatured: false, source: "web", ...extra });

  it("takes the public fan comment that says most, a featured one first, the newest on a tie", () => {
    expect(pickComment([sig("would love to see it"), sig("Regulatory capture is a phrase I'd love unpacked.")])).toEqual({
      kind: "comment",
      text: "Regulatory capture is a phrase I'd love unpacked.",
      votes: 0,
    });
    expect(pickComment([sig("The newest reason, same size."), sig("An older reason, same size.")])?.text).toBe(
      "The newest reason, same size.",
    );
    expect(
      pickComment([sig("A much longer reason to have this conversation soon."), sig("Starred by the host.", { isFeatured: true })])
        ?.text,
    ).toBe("Starred by the host.");
  });

  it("never quotes a seeded, private or too-long signature, or one too short to say anything", () => {
    expect(
      pickComment([
        sig("Seeded by the admin flow as a persona.", { source: "admin", isFeatured: true }),
        sig("Written by the testnet seed script.", { id: "ceed0000-0000-4000-8000-000000000001" }),
        sig("A private reason someone gave.", { isPublic: false }),
        sig("x".repeat(141)),
        sig("Experience"),
        sig("..."),
        sig("QA E2E verification comment 1782235796113"),
        sig("Lets test now - after refactor edit again"),
        sig("Helllo world anon, checking the form"),
      ]),
    ).toBeNull();
  });
});

describe("chooseQuote", () => {
  const q: LiveQuote = { kind: "question", text: "A fan question here?", votes: 1 };
  const t: LiveQuote = { kind: "topic", text: "A fan topic here", votes: 5 };
  const c: LiveQuote = { kind: "comment", text: "A comment left with a vote", votes: 0 };

  it("prefers a question, then a topic, then a vote comment", () => {
    expect(chooseQuote(q, t, c)).toBe(q);
    expect(chooseQuote(null, t, c)).toBe(t);
    expect(chooseQuote(null, null, c)).toBe(c);
    expect(chooseQuote(null, null, null)).toBeNull();
  });
});

describe("pickLive", () => {
  it("ranks by the total count, then this week's gain", () => {
    const picked = pickLive([nomination("A", "s1", 300, 1), nomination("B", "s2", 900, 0), nomination("C", "s3", 300, 5)]);
    expect(picked.map((n) => n.guest)).toEqual(["B", "C", "A"]);
  });

  it("drops a nomination with no fan words on it, however big", () => {
    const picked = pickLive([nomination("Big, silent", "s1", 9000, 9, null), nomination("Small, quoted", "s2", 12)]);
    expect(picked.map((n) => n.guest)).toEqual(["Small, quoted"]);
  });

  it("shows a person once, even when they are wanted on two shows", () => {
    const picked = pickLive([nomination("Ada", "s1", 100), nomination("ada", "s2", 80), nomination("Bo", "s3", 10)]);
    expect(picked.map((n) => n.key)).toEqual(["s1:Ada", "s3:Bo"]);
  });

  it(`gives one show at most ${LIVE_PER_SHOW} cards`, () => {
    const picked = pickLive([
      nomination("A", "JRE", 900),
      nomination("B", "JRE", 800),
      nomination("C", "JRE", 700),
      nomination("D", "Lex", 10),
    ]);
    expect(picked.map((n) => n.guest)).toEqual(["A", "B", "D"]);
  });

  it(`stops at ${LIVE_COUNT} and drops the unreadable rows`, () => {
    const rows = Array.from({ length: LIVE_COUNT + 4 }, (_, i) => nomination(`G${i}`, `s${i}`, 100 - i));
    const picked = pickLive([null, ...rows, null]);
    expect(picked).toHaveLength(LIVE_COUNT);
    expect(picked[0].guest).toBe("G0");
  });
});

describe("dealSlots", () => {
  it(`deals the cards round-robin into ${LIVE_SHOWN} slots, so the first screen is the top ${LIVE_SHOWN}`, () => {
    expect(dealSlots([1, 2, 3, 4, 5, 6, 7])).toEqual([
      [1, 4, 7],
      [2, 5],
      [3, 6],
    ]);
  });

  it("makes no empty slots when there are fewer cards than slots", () => {
    expect(dealSlots([1, 2])).toEqual([[1], [2]]);
    expect(dealSlots([])).toEqual([]);
  });
});
