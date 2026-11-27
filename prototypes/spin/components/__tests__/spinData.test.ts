import { SPIN_LANES } from "../../research/lanes";
import { spinCards, spinShows, spinSpeakers } from "../data";
import { resolveLandings } from "../spinLogic";

/**
 * The pool is the product here, so its rules are tests rather than a style
 * guide: a card that breaks one would ship as a broken landing, a dead link, a
 * joke in the wrong register, or a vote behind someone who is not on dLogos.
 * These run on the pool as the page loads it (after `data.ts` normalizes it).
 *
 * Size floors are the pool as built on 2026-09-20: the build stopped at 129 of
 * its 250 target when the Anthropic account ran out of credit. Running
 * `buildPool.ts` again keeps this pool and tops it up; raise the floors when it does.
 */
const MIN_CARDS = 120;
const MIN_PEOPLE = 100;
const MIN_PER_LANE = 5;

const words = (text: string) => text.trim().split(/\s+/).length;
/** Sentence ends, not counting a lone initial ("Stephen A.") or "U.S.". */
const sentenceEnds = (text: string) => (text.match(/(?<![A-Z])[.?](?=\s|$)/g) ?? []).length;

describe("spin pool", () => {
  it("is people who are real dLogos speakers, each once, with a face", () => {
    expect(spinSpeakers.length).toBeGreaterThanOrEqual(MIN_PEOPLE);
    expect(new Set(spinSpeakers.map((s) => s.key)).size).toBe(spinSpeakers.length);
    expect(new Set(spinSpeakers.map((s) => s.dlogosSlug)).size).toBe(spinSpeakers.length);
    for (const s of spinSpeakers) {
      expect(s.dlogosSlug).toMatch(/^[a-z0-9-]+$/);
      expect(s.name.trim().length).toBeGreaterThan(2);
      // No emoji or second-script suffix: a split flag in the initials breaks hydration.
      expect(s.name).not.toMatch(/[\uD800-\uDFFF\u2600-\u27BF]|\s[/|]/);
      expect(s.imageUrl).toMatch(/^https:\/\//);
    }
  });

  it("is the 60 verified shows, each pinned to its real dLogos page", () => {
    expect(spinShows).toHaveLength(60);
    expect(new Set(spinShows.map((s) => s.key)).size).toBe(60);
    for (const s of spinShows) {
      expect(s.imageUrl).toMatch(/^https:\/\//);
      expect(s.dlogosSlug).toBeTruthy();
      expect(s.dlogosId).toBeTruthy();
    }
  });

  it("keeps taglines short", () => {
    for (const s of spinSpeakers) expect(words(s.tagline)).toBeLessThanOrEqual(7);
  });
});

describe("spin cards", () => {
  it("has enough landings and every one resolves to a person and a show", () => {
    expect(spinCards.length).toBeGreaterThanOrEqual(MIN_CARDS);
    expect(spinCards.length).toBeLessThanOrEqual(320);
    expect(resolveLandings(spinSpeakers, spinShows, spinCards)).toHaveLength(spinCards.length);
  });

  it("never pairs the same two twice, puts every person on the reels, and nobody on more than four cards", () => {
    const ids = spinCards.map((c) => `${c.speakerKey}--${c.showKey}`);
    expect(new Set(ids).size).toBe(ids.length);
    const perSpeaker = new Map<string, number>();
    spinCards.forEach((c) => perSpeaker.set(c.speakerKey, (perSpeaker.get(c.speakerKey) ?? 0) + 1));
    for (const s of spinSpeakers) expect(perSpeaker.get(s.key) ?? 0).toBeGreaterThanOrEqual(1);
    // Three written cards at most; a real nomination fans already started can make a fourth.
    perSpeaker.forEach((n) => expect(n).toBeLessThanOrEqual(4));
  });

  it("spreads across all seven lanes", () => {
    for (const lane of SPIN_LANES) expect(spinCards.filter((c) => c.lane === lane).length).toBeGreaterThanOrEqual(MIN_PER_LANE);
  });

  it("keeps the headline short and the why to ONE sentence", () => {
    for (const c of spinCards) {
      expect(words(c.headline)).toBeLessThanOrEqual(9);
      expect(c.headline).toMatch(/[.?]$/);
      expect(words(c.line)).toBeLessThanOrEqual(30);
      expect(sentenceEnds(c.line)).toBe(1);
    }
  });

  it("mixes the verdicts and pays enough jackpots to keep the rhythm", () => {
    const count = (v: string) => spinCards.filter((c) => c.verdict === v).length;
    for (const v of ["hilarious", "absurd", "timely", "great_pick"]) expect(count(v)).toBeGreaterThanOrEqual(10);
    expect(count("jackpot")).toBeGreaterThanOrEqual(10);
  });

  it("a jackpot is a real nomination with a count and a page; nothing else claims to be", () => {
    for (const c of spinCards) {
      if (c.verdict === "jackpot") {
        expect(c.existing?.votes).toBeGreaterThan(0);
        expect(c.existing?.href).toMatch(/^\/podcasts\/[^/]+\/guests\/[^/]+$/);
      } else {
        expect(c.existing).toBeNull();
      }
    }
  });

  it("every card is sourced, with real https links, and every researched card says what happened and when it was written", () => {
    for (const c of spinCards) {
      // A jackpot's proof is its live nomination page; everything else cites what it claims.
      if (!c.existing) expect(c.sources.length).toBeGreaterThanOrEqual(1);
      expect(c.sources.length).toBeLessThanOrEqual(3);
      for (const s of c.sources) {
        expect(s.url).toMatch(/^https:\/\//);
        expect(s.publisher.trim()).not.toBe("");
        expect(s.title.trim()).not.toBe("");
      }
      if (c.origin === "researched" || c.origin === "real") {
        expect(c.whyNow?.length ?? 0).toBeGreaterThan(10);
        expect(c.promptVersion).toMatch(/^spin-research\//);
        expect(c.createdAt).toBeTruthy();
      }
    }
  });

  it("brings its own share posts on every researched card", () => {
    for (const c of spinCards.filter((x) => x.origin === "researched" || x.origin === "real")) {
      expect(c.share?.hype.length ?? 0).toBeGreaterThan(10);
      expect(c.share?.ask.length ?? 0).toBeGreaterThan(10);
      expect(c.share?.direct.length ?? 0).toBeGreaterThan(10);
    }
  });

  it("stays in register: no em or en dashes, no exclamation marks, no emoji, no hashtags", () => {
    const texts = [
      ...spinSpeakers.map((s) => s.tagline),
      ...spinCards.flatMap((c) => [c.headline, c.line, c.whyNow ?? "", c.share?.hype ?? "", c.share?.ask ?? "", c.share?.direct ?? ""]),
    ];
    for (const text of texts) {
      expect(text).not.toMatch(/[—–!#]/);
      // Emoji live in the astral and symbol blocks; none of those belong in a card.
      expect(text).not.toMatch(/[\uD83C-\uDBFF\u2600-\u27BF]/);
    }
  });
});
