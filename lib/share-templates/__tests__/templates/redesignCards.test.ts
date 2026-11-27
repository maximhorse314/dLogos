/**
 * The nomination families redrawn to the 2026-10 designs, through the real
 * draw dispatch: what text lands on the canvas. A recording context stands in
 * for canvas; widths are 0.5em per glyph, enough for the fit and wrap logic.
 * Every card is drawn with an admin CTA asking for a "Vote now" button, which
 * the designs do not have, and a short link, which they print.
 */

import { drawCandidate } from "../../render";
import type { CandidateData } from "../../shared/types";

function recorder() {
  const texts: string[] = [];
  let font = "400 10px x";
  const gradient = { addColorStop: () => undefined };
  const target: Record<string, unknown> = {
    fillText: (t: string) => texts.push(t),
    measureText: (t: string) => {
      const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10);
      return { width: t.length * size * 0.5, fontBoundingBoxAscent: size * 0.8, fontBoundingBoxDescent: size * 0.25 };
    },
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    getImageData: () => ({ data: [0, 0, 0, 255] }),
  };
  const ctx = new Proxy(target, {
    get: (t, k: string) => (k in t ? t[k] : k === "font" ? font : () => undefined),
    set: (t, k: string, v) => {
      if (k === "font") font = v;
      else t[k] = v;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
}

const LINK = "dlogos.xyz/d/michael-on-joe-rogan-experience";
const pair = {
  guest: { name: "Michael Saylor", imageUrl: null },
  podcast: { name: "The Joe Rogan Experience", imageUrl: null },
  cta: { label: "Vote now", style: "primary" as const, siteLabel: LINK },
};
const fan = (name: string) => ({ text: `${name} wants this.`, name, imageUrl: null, role: "fan" as const });

function draw(item: CandidateData, theme: "light" | "dark" = "light"): string {
  const { ctx, texts } = recorder();
  drawCandidate(ctx, item, theme, { wordmark: null });
  return texts.join(" ");
}

const BATCH_1: Array<[string, CandidateData]> = [
  ["voices", { kind: "nomination-voices", data: { ...pair, quotes: [fan("Ada"), fan("Bo"), fan("Cy")] } }],
  ["supporter quote", { kind: "nomination-voices", data: { ...pair, quotes: [fan("Ada")] } }],
  ["question", { kind: "nomination-question", data: { ...pair, question: "What changed your mind?", asker: null, wantCount: 3 } }],
  ["catalyst", { kind: "nomination-catalyst", data: { ...pair, catalyst: { name: "Lex Fridman", imageUrl: null }, descriptor: "Host and researcher." } }],
];

const BATCH_2: Array<[string, CandidateData]> = [
  ["invitation", { kind: "nomination-invitation", data: { ...pair } }],
  ["milestone", { kind: "nomination-milestone", data: { ...pair, votes: 333, recentVoters: [] } }],
  ["generic", { kind: "nomination-generic", data: { ...pair, headline: "Make it happen", body: "One vote per fan." } }],
  ["founding pledge", { kind: "nomination-pledge-founding", data: { ...pair, backerCount: 0, beneficiary: null } }],
];

const voters = [{ name: "Ada Lovelace", imageUrl: null }, { name: "Bo Diddley", imageUrl: null }, { name: "Cy Young", imageUrl: null }, { name: "Di Fletcher", imageUrl: null }];
const BATCH_3: Array<[string, CandidateData]> = [
  ["voters", { kind: "nomination-voters", data: { ...pair, votes: 333, recentVoters: voters } }],
  ["next rung", { kind: "nomination-next-rung", data: { ...pair, votes: 333, recentVoters: [] } }],
  ["to the host", { kind: "nomination-to-the-host", data: { ...pair, votes: 12, recentVoters: [] } }],
  ["first movers", { kind: "nomination-first-movers", data: { ...pair, votes: 3, recentVoters: [] } }],
  ["rally poster", { kind: "nomination-rally-poster", data: { ...pair, votes: 1, recentVoters: [voters[0]] } }],
];

const sarah = { name: "Sarah K.", imageUrl: null };
const amf = { name: "Against Malaria Foundation", logoUrl: null };
const PLEDGE: Array<[string, CandidateData]> = [
  ["pledge, backer and cause", { kind: "nomination-pledge-cause", data: { ...pair, amountCents: 100000, backer: sarah, beneficiary: amf } }],
  ["pledge, the figure", { kind: "nomination-pledge-figure", data: { ...pair, amountCents: 100000, backer: sarah, beneficiary: amf } }],
  ["pledge, the pair", { kind: "nomination-pledge-pair", data: { ...pair, amountCents: 100000, backer: sarah, beneficiary: amf } }],
];

describe("2026-10 redesigned nomination cards", () => {
  it.each([...BATCH_1, ...BATCH_2, ...BATCH_3, ...PLEDGE])("%s: no button even when the admin CTA asks for one, the short link printed", (_, item) => {
    for (const theme of ["light", "dark"] as const) {
      const out = draw(item, theme);
      expect(out).not.toContain("Vote now");
      expect(out).toContain(LINK);
    }
  });

  it("pledge, backer and cause: the backer, the figure and the cause, the pairing beneath", () => {
    const out = draw(PLEDGE[0][1]);
    expect(out).toContain("Sarah K. pledged ");
    expect(out).toContain("$1,000");
    expect(out).toContain("Against Malaria Foundation");
    expect(out).toContain("for ");
    expect(out).toContain("Michael Saylor");
    expect(out).toContain("The Joe Rogan Experience");
  });

  it("pledge, backer and cause: a private backer is never named; a hidden figure is dropped", () => {
    const priv = draw({ kind: "nomination-pledge-cause", data: { ...pair, amountCents: 100000, backer: null, beneficiary: amf } });
    expect(priv).toContain("Pledged ");
    expect(priv).not.toMatch(/Sarah|Anonymous|a fan/);
    const hidden = draw({ kind: "nomination-pledge-cause", data: { ...pair, amountCents: null, backer: sarah, beneficiary: amf } });
    expect(hidden).toContain("Sarah K. pledged");
    expect(hidden).not.toContain("$");
  });

  it("pledge, the figure: the eyebrow, the amount and the cause; no cause leaves the pairing", () => {
    const out = draw(PLEDGE[1][1]);
    expect(out).toContain("I PLEDGED");
    expect(out).toContain("$1,000");
    expect(out).toContain("Against Malaria Foundation");
    const noCause = draw({ kind: "nomination-pledge-figure", data: { ...pair, amountCents: 2500, backer: sarah, beneficiary: null } });
    expect(noCause).toContain("$25");
    expect(noCause).toContain("Michael Saylor");
    expect(noCause).not.toContain("Against Malaria");
  });

  it("pledge, the pair: the eyebrow, the amount and the pairing", () => {
    const out = draw(PLEDGE[2][1]);
    expect(out).toContain("PLEDGED");
    expect(out).toContain("$1,000");
    expect(out).toContain("Michael Saylor");
  });

  it("falls back to dlogos.xyz without a short link", () => {
    const item: CandidateData = { kind: "nomination-question", data: { ...pair, cta: { label: "", siteLabel: null }, question: "Why?", asker: null, wantCount: 1 } };
    expect(draw(item)).toContain("dlogos.xyz");
  });

  it("voices: three rows with every name, one quote takes the supporter-quote layout", () => {
    const three = draw(BATCH_1[0][1]);
    for (const n of ["Ada", "Bo", "Cy"]) expect(three).toContain(n);
    expect(three).toContain("Backing ");
    const one = draw(BATCH_1[1][1]);
    expect(one).toContain("Ada");
    expect(one).not.toContain("Bo");
  });

  it("question: the eyebrow, the quoted question and the want line", () => {
    const out = draw(BATCH_1[2][1]);
    expect(out).toContain("FAN QUESTION");
    expect(out).toContain("“What changed your mind?”");
    expect(out).toContain("3 fans want this asked");
  });

  it("invitation: the design's two lines", () => {
    const out = draw(BATCH_2[0][1]);
    expect(out).toContain("Your vote gets ");
    expect(out).toContain(" closer to");
  });

  it("milestone: the numeral and its line; no numeral without a count", () => {
    const out = draw(BATCH_2[1][1]);
    expect(out).toContain("333");
    expect(out).toContain("votes for ");
    const unknown = draw({ kind: "nomination-milestone", data: { ...pair, votes: null } });
    expect(unknown).not.toContain("333");
  });

  it("generic: the composer's words verbatim, the template's wording when empty", () => {
    const out = draw(BATCH_2[2][1]);
    expect(out).toContain("Make it happen");
    expect(out).toContain("One vote per fan.");
    const empty = draw({ kind: "nomination-generic", data: { ...pair, headline: "  ", body: null } });
    expect(empty).toContain("The conversation fans keep asking for");
  });

  it("founding pledge: the design's ask, no beneficiary drawn", () => {
    const out = draw({ kind: "nomination-pledge-founding", data: { ...pair, backerCount: 0, beneficiary: { name: "Charity Water", logoUrl: null } } });
    expect(out).toContain("Be the first to pledge");
    expect(out).toContain("Open the fund that brings ");
    expect(out).not.toContain("Charity Water");
  });

  it("voters: three names, the rest counted from the real total, first names under the hexes", () => {
    const out = draw(BATCH_3[0][1]);
    expect(out).toContain("Backed by ");
    expect(out).toContain("Ada Lovelace");
    expect(out).toContain(" and 330 others");
    expect(out).toContain("Di");
    const exact = draw({ kind: "nomination-voters", data: { ...pair, votes: 3, recentVoters: voters.slice(0, 3) } });
    expect(exact).toContain(" and ");
    expect(exact).not.toContain("others");
  });

  it("next rung: the gap to the next rung on the app's own ladder", () => {
    const out = draw(BATCH_3[1][1]);
    // 333 votes: the next VOTE_LADDER rung is 500.
    expect(out).toContain("167");
    expect(out).toContain("votes to go until 500");
    expect(out).toContain("NEXT GOAL");
  });

  it("to the host: addressed to the show, no host name invented, the count", () => {
    const out = draw(BATCH_3[2][1]);
    expect(out).toContain("TO THE HOST OF");
    expect(out).toContain("Your next guest:");
    expect(out).toContain("12");
    expect(out).toContain("votes so far");
    expect(out).not.toContain("mine included");
  });

  it("first movers and the rally poster speak the design's words", () => {
    expect(draw(BATCH_3[3][1])).toContain("Be one of the first to back ");
    const rally = draw(BATCH_3[4][1]);
    expect(rally).toContain("Help get");
    expect(rally).toContain("VOTE SO FAR");
  });

  it("catalyst: the eyebrow, the name and the descriptor", () => {
    const out = draw(BATCH_1[3][1]);
    expect(out).toContain("NOW BACKING THIS CAMPAIGN");
    expect(out).toContain("Lex Fridman");
    expect(out).toContain("Host and researcher.");
  });
});

const SPEAKER_LINK = "dlogos.xyz/d/dario-amodei";
const show = (name: string) => ({ name, imageUrl: null });
const speaker = {
  speaker: { name: "Dario Amodei", imageUrl: null },
  cta: { label: "Vote now", style: "primary" as const, siteLabel: SPEAKER_LINK },
};
const TOP3 = [
  { show: show("The Joe Rogan Experience"), votes: 333 },
  { show: show("Lex Fridman Podcast"), votes: 29 },
  { show: show("Huberman Lab"), votes: 18 },
];
const SPEAKERS: Array<[string, CandidateData]> = [
  ["speaker default", { kind: "speaker-default", data: { ...speaker, showsCount: 3, votesTotal: 403, topShows: TOP3 } }],
  [
    "speaker momentum",
    { kind: "speaker-momentum", data: { ...speaker, windowDays: 30, votesInWindow: 1208, votesTotal: 1400, showsCount: 3, topShowsInWindow: TOP3 } },
  ],
  ["speaker rooms", { kind: "speaker-rooms", data: { ...speaker, showsCount: 3, votesTotal: 380, topShows: TOP3 } }],
  ["speaker tally centred", { kind: "speaker-tally-centred", data: { ...speaker, showsCount: 3, votesTotal: 403, topShows: TOP3 } }],
  ["speaker head to head", { kind: "speaker-duel", data: { ...speaker, showsCount: 3, votesTotal: 380, topShows: TOP3 } }],
];

describe("2026-10 redesigned speaker cards", () => {
  it.each(SPEAKERS)("%s: no button even when the admin CTA asks for one, the link printed", (_, item) => {
    for (const theme of ["light", "dark"] as const) {
      const out = draw(item, theme);
      expect(out).not.toContain("Vote now");
      expect(out).toContain(SPEAKER_LINK);
    }
  });

  it("default: booking line, the show count, the facts with the leader", () => {
    const out = draw(SPEAKERS[0][1]);
    expect(out).toContain("Fans want ");
    expect(out).toContain("on 3 shows");
    expect(out).toContain("403 votes so far");
    expect(out).toContain(" leads");
    const one = draw({ kind: "speaker-default", data: { ...speaker, showsCount: 1, votesTotal: 5, topShows: TOP3.slice(0, 1) } });
    expect(one).toContain("The Joe Rogan Experience");
    expect(one).not.toContain(" leads");
    const unknown = draw({ kind: "speaker-default", data: { ...speaker, showsCount: null, votesTotal: null, topShows: [] } });
    expect(unknown).toContain("Where do fans want ");
    expect(unknown).not.toContain("so far");
  });

  it("momentum: the delta, the real window, the per-show counts", () => {
    const out = draw(SPEAKERS[1][1]);
    expect(out).toContain("+1,208");
    expect(out).toContain(" in the last 30 days");
    expect(out).toContain("333");
    expect(out).not.toContain("90 days");
  });

  it("rooms, tally and head to head speak the design's words", () => {
    const rooms = draw(SPEAKERS[2][1]);
    expect(rooms).toContain("Where fans want ");
    expect(rooms).toContain("Huberman Lab");
    expect(rooms).toContain("18 votes");
    const tally = draw(SPEAKERS[3][1]);
    expect(tally).toContain("403");
    expect(tally).toContain(" across 3 shows");
    const duel = draw(SPEAKERS[4][1]);
    expect(duel).toContain("’s next mic: you decide");
    expect(duel).toContain("333");
    expect(duel).toContain("29");
    expect(duel).not.toContain("Huberman Lab");
  });
});

const PODCAST_LINK = "dlogos.xyz/d/joe-rogan-experience";
const podcast = {
  podcast: { name: "The Joe Rogan Experience", imageUrl: null },
  cta: { label: "Vote now", style: "primary" as const, siteLabel: PODCAST_LINK },
};
const guest = (name: string, votes: number) => ({ guest: { name, imageUrl: null }, votes });
const PODCASTS: Array<[string, CandidateData]> = [
  ["podcast default", { kind: "podcast-default", data: { ...podcast, nominationsCount: 218, votesTotal: 3107, topGuests: [] } }],
  [
    "podcast top 3 guests",
    {
      kind: "podcast-leaderboard",
      data: { ...podcast, nominationsCount: 218, votesTotal: 3107, topGuests: [guest("Ada Lovelace", 1186), guest("Bo Diddley", 890), guest("Cy Young", 1)] },
    },
  ],
];

describe("2026-10 redesigned podcast cards", () => {
  it.each(PODCASTS)("%s: no button even when the admin CTA asks for one, the link printed", (_, item) => {
    for (const theme of ["light", "dark"] as const) {
      const out = draw(item, theme);
      expect(out).not.toContain("Vote now");
      expect(out).not.toContain("Nominate");
      expect(out).toContain(PODCAST_LINK);
    }
  });

  it("default: the ask, votes across guests; a known empty board prints no facts; unknown says less", () => {
    const out = draw(PODCASTS[0][1]);
    expect(out).toContain("Who do you want on");
    expect(out).toContain("3,107 votes");
    expect(out).toContain(" across 218 guests");
    const empty = draw({ kind: "podcast-default", data: { ...podcast, nominationsCount: 0, votesTotal: 0, topGuests: [] } });
    expect(empty).not.toContain("No guests");
    expect(empty).not.toContain("guests");
    expect(empty).not.toContain("0 votes");
    const unknown = draw({ kind: "podcast-default", data: { ...podcast, nominationsCount: null, votesTotal: null, topGuests: [] } });
    expect(unknown).not.toContain("guests");
    expect(unknown).not.toContain("votes");
  });

  it("top 3 guests: the title, the ranked rows with counts and units, the show's facts", () => {
    const out = draw(PODCASTS[1][1]);
    expect(out).toContain("Most requested");
    expect(out).toContain("Ranked by fan votes");
    for (const t of ["1", "2", "3", "Ada Lovelace", "Bo Diddley", "Cy Young", "1,186", "890", "vote"]) expect(out).toContain(t);
    expect(out).toContain("3,107 votes · 218 guests");
  });
});
