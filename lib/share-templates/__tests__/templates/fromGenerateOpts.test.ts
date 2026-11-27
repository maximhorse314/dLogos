import {
  ctaFromOpts,
  guestCardFromOpts,
  podcastCardFromOpts,
  renderOptionsFromOpts,
  speakerCardFromOpts,
} from "@/lib/share-templates/shared/fromGenerateOpts";
import { nominationToneHeadline, resolveCta, segmentsText, CTA_VOTE } from "@/lib/share-templates/shared/copy";
import type { NominationCardData } from "@/lib/share-templates/shared/types";

/**
 * Task 1 of the admin-hub sweep: the production `ensure*` chokepoints render the
 * approved candidates register instead of the legacy draw functions. These are
 * the pure mappers that turn the chokepoints' ALREADY-RESOLVED opts (overrides
 * substituted by `withEntityOverrides` upstream) into `CandidateData`.
 */

const guestOpts = {
  guestName: "Michael Saylor",
  podcastName: "The Joe Rogan Experience",
  voteCount: 333,
};

function nomination(card: ReturnType<typeof guestCardFromOpts>): NominationCardData {
  expect(card.kind).toBe("nomination-default");
  return card.data as NominationCardData;
}

describe("guestCardFromOpts: tone → the nomination-default family with the tone's words", () => {
  it("maps default to the imperative headline the register already carries", () => {
    const d = nomination(guestCardFromOpts(guestOpts, "default"));
    expect(segmentsText(nominationToneHeadline(d))).toBe("Get Michael Saylor on The Joe Rogan Experience");
    expect(d.votes).toBe(333);
  });

  it("each tone speaks its own line, and all five are distinct", () => {
    const lines = (["default", "casual", "thoughtful", "rally", "hype"] as const).map((tone) =>
      segmentsText(nominationToneHeadline(nomination(guestCardFromOpts(guestOpts, tone))))
    );
    expect(new Set(lines).size).toBe(5);
    expect(lines[1]).toBe("Who else wants Michael Saylor on The Joe Rogan Experience?");
    expect(lines[2]).toBe("The conversation that needs to happen: Michael Saylor on The Joe Rogan Experience");
    expect(lines[3]).toBe("The fans are speaking: Michael Saylor on The Joe Rogan Experience");
    expect(lines[4]).toBe("Make Michael Saylor on The Joe Rogan Experience happen");
  });

  it("keeps the register: no em dashes, no exclamation marks, no terminal punctuation on a statement", () => {
    for (const tone of ["default", "casual", "thoughtful", "rally", "hype"] as const) {
      const line = segmentsText(nominationToneHeadline(nomination(guestCardFromOpts(guestOpts, tone))));
      expect(line).not.toMatch(/[—!]/);
      // Casual is the one question (the 2026-10 "Who else wants ...?" design); the rest are statements.
      expect(line).not.toMatch(tone === "casual" ? /[.!]$/ : /[.?!]$/);
    }
  });

  it("names the guest as a person and the show as a show in every tone", () => {
    for (const tone of ["default", "casual", "thoughtful", "rally", "hype"] as const) {
      const segs = nominationToneHeadline(nomination(guestCardFromOpts(guestOpts, tone)));
      expect(segs.some((s) => s.tone === "person" && s.text === "Michael Saylor")).toBe(true);
      expect(segs.some((s) => s.tone === "show" && s.text === "The Joe Rogan Experience")).toBe(true);
    }
  });

  it("an admin customTitle wins the DEFAULT tone's headline and never a fan's tone", () => {
    const withTitle = { ...guestOpts, customTitle: "The interview Bitcoin has been waiting for" };
    expect(segmentsText(nominationToneHeadline(nomination(guestCardFromOpts(withTitle, "default"))))).toBe(
      "The interview Bitcoin has been waiting for"
    );
    expect(segmentsText(nominationToneHeadline(nomination(guestCardFromOpts(withTitle, "rally"))))).toBe(
      "The fans are speaking: Michael Saylor on The Joe Rogan Experience"
    );
    // Blank is no title, never a blank headline.
    expect(
      segmentsText(nominationToneHeadline(nomination(guestCardFromOpts({ ...guestOpts, customTitle: "  " }, "default"))))
    ).toBe("Get Michael Saylor on The Joe Rogan Experience");
  });

  it("is X-less safe: no handle is consumed, missing images stay null (initials draw)", () => {
    const d = nomination(guestCardFromOpts({ guestName: "Jamie Lee Curtis", podcastName: "SmartLess", voteCount: 2 }));
    expect(d.guest.imageUrl).toBeNull();
    expect(d.podcast.imageUrl).toBeNull();
  });

  it("a count we were not given is null, never zero; a real zero survives", () => {
    expect(nomination(guestCardFromOpts({ guestName: "A", podcastName: "B" })).votes).toBeNull();
    expect(nomination(guestCardFromOpts({ guestName: "A", podcastName: "B", voteCount: 0 })).votes).toBe(0);
  });
});

describe("podcast and speaker mappers: identity only, counts unknown", () => {
  it("podcast-default carries null counts and an empty board (the opts carry no figures)", () => {
    const card = podcastCardFromOpts({ podcastName: "The Joe Rogan Experience" });
    expect(card.kind).toBe("podcast-default");
    if (card.kind !== "podcast-default") return;
    expect(card.data.nominationsCount).toBeNull();
    expect(card.data.votesTotal).toBeNull();
    expect(card.data.topGuests).toEqual([]);
  });

  it("speaker-default carries null counts and an empty board", () => {
    const card = speakerCardFromOpts({ guestName: "Michael Saylor" });
    expect(card.kind).toBe("speaker-default");
    if (card.kind !== "speaker-default") return;
    expect(card.data.speaker.name).toBe("Michael Saylor");
    expect(card.data.showsCount).toBeNull();
    expect(card.data.votesTotal).toBeNull();
    expect(card.data.topShows).toEqual([]);
  });

  // T4: the chokepoints now READ the board on a cache miss (`podcastBoardFacts` /
  // `speakerBoardFacts` in generate.ts), so the facts line and top-three row the
  // approved compositions carry can actually render.
  it("podcast-default carries the board facts it was given", () => {
    const card = podcastCardFromOpts({
      podcastName: "The Joe Rogan Experience",
      nominationsCount: 218,
      votesTotal: 3107,
      topGuests: [{ guest: { name: "Michael Saylor", imageUrl: null }, votes: 1186 }],
    });
    if (card.kind !== "podcast-default") throw new Error("wrong kind");
    expect(card.data.nominationsCount).toBe(218);
    expect(card.data.votesTotal).toBe(3107);
    expect(card.data.topGuests).toHaveLength(1);
  });

  it("speaker-default carries the shows it was given", () => {
    const card = speakerCardFromOpts({
      guestName: "Michael Saylor",
      showsCount: 7,
      votesTotal: 1275,
      topShows: [{ show: { name: "Dwarkesh Podcast", imageUrl: null }, votes: 88 }],
    });
    if (card.kind !== "speaker-default") throw new Error("wrong kind");
    expect(card.data.showsCount).toBe(7);
    expect(card.data.votesTotal).toBe(1275);
    expect(card.data.topShows).toHaveLength(1);
  });

  // The rule the whole enrichment rests on: a read that did not happen is not a
  // zero. `podcastBoardFacts` returns null on any failure and the spread is a
  // no-op, so an unread board must land on null/[] and NOT on 0.
  it("a board fact explicitly passed as null stays null, never 0", () => {
    const card = podcastCardFromOpts({ podcastName: "X", nominationsCount: null, votesTotal: null, topGuests: [] });
    if (card.kind !== "podcast-default") throw new Error("wrong kind");
    expect(card.data.nominationsCount).toBeNull();
    expect(card.data.votesTotal).toBeNull();
    const s = speakerCardFromOpts({ guestName: "Y", showsCount: null, votesTotal: null });
    if (s.kind !== "speaker-default") throw new Error("wrong kind");
    expect(s.data.showsCount).toBeNull();
    expect(s.data.topShows).toEqual([]);
  });

  // A REAL zero is a fact and must survive: it is what makes both cards say
  // "nothing here yet" and ask to nominate rather than to vote.
  it("a real zero survives as zero", () => {
    const card = podcastCardFromOpts({ podcastName: "X", nominationsCount: 0, votesTotal: 0 });
    if (card.kind !== "podcast-default") throw new Error("wrong kind");
    expect(card.data.nominationsCount).toBe(0);
    const s = speakerCardFromOpts({ guestName: "Y", showsCount: 0 });
    if (s.kind !== "speaker-default") throw new Error("wrong kind");
    expect(s.data.showsCount).toBe(0);
  });
});

describe("the CTA: absent falls to the family default, an override wins, none survives", () => {
  it("no persisted cta → undefined → resolveCta lands on the family default (primary Vote)", () => {
    expect(ctaFromOpts({})).toBeUndefined();
    // RESTATED: a resolved CTA carries its ALIGNMENT now, and absent means the
    // family's own (left for every family that does not pass one).
    expect(resolveCta(ctaFromOpts({}), CTA_VOTE)).toEqual({ label: "Vote", style: "primary", align: "left" });
  });

  it("a persisted label + style both reach the card", () => {
    expect(ctaFromOpts({ ctaLabel: "Nominate", ctaStyle: "gold" })).toEqual({ label: "Nominate", style: "gold" });
  });

  it("a label alone keeps the family's default style; a style alone keeps the default label", () => {
    expect(ctaFromOpts({ ctaLabel: "Back this" })).toEqual({ label: "Back this" });
    // ...so a gold-by-default family (the pledge cards) stays gold.
    expect(resolveCta(ctaFromOpts({ ctaLabel: "Back this" }), CTA_VOTE, "gold").style).toBe("gold");
    const styleOnly = ctaFromOpts({ ctaStyle: "goldOutline" });
    expect(styleOnly?.style).toBe("goldOutline");
    expect(resolveCta(styleOnly, CTA_VOTE).label).toBe("Vote");
  });

  it("style none survives (the footer then draws no button); '' means no override", () => {
    expect(ctaFromOpts({ ctaStyle: "none" })).toEqual({ label: "", style: "none" });
    expect(resolveCta(ctaFromOpts({ ctaStyle: "none" }), CTA_VOTE).style).toBe("none");
    expect(ctaFromOpts({ ctaStyle: "" })).toBeUndefined();
    expect(ctaFromOpts({ ctaLabel: "   " })).toBeUndefined();
  });

  it("every mapper threads the cta into its card", () => {
    const cta = { ctaLabel: "Nominate", ctaStyle: "secondary" as const };
    expect(nomination(guestCardFromOpts({ ...guestOpts, ...cta })).cta).toEqual({ label: "Nominate", style: "secondary" });
    const p = podcastCardFromOpts({ podcastName: "X", ...cta });
    if (p.kind === "podcast-default") expect(p.data.cta).toEqual({ label: "Nominate", style: "secondary" });
    const s = speakerCardFromOpts({ guestName: "Y", ...cta });
    if (s.kind === "speaker-default") expect(s.data.cta).toEqual({ label: "Nominate", style: "secondary" });
  });
});

describe("render options: the admin background override reaches the renderer", () => {
  it("passes a resolved backgroundUrl through and blank as null", () => {
    expect(renderOptionsFromOpts({ backgroundUrl: "https://x/y.jpg" })).toEqual({ backgroundUrl: "https://x/y.jpg" });
    expect(renderOptionsFromOpts({})).toEqual({ backgroundUrl: null });
  });
});
