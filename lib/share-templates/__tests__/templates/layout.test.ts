import { barWidths, ellipsize, ellipsizeNameKeepTail, fitFontSize, fitPairSentence, truncateByWord, wrapSegments, type Measure } from "../../shared/layout";
import type { CopySegment } from "../../shared/copy";

// A fake measure: every character is 0.5em wide, so widths are predictable.
const measure: Measure = (text, font) => Array.from(text).length * font.size * 0.5;

const seg = (text: string, tone: CopySegment["tone"] = "ink"): CopySegment => ({ text, tone });

describe("wrapSegments", () => {
  it("keeps a short headline on one line and preserves tones per token", () => {
    const { lines, truncated } = wrapSegments([seg("Get "), seg("Michael Saylor", "person"), seg(" on "), seg("JRE", "show")], measure, {
      maxWidth: 10_000,
      maxLines: 2,
      font: { size: 10, weight: 500 },
    });
    expect(truncated).toBe(false);
    expect(lines).toHaveLength(1);
    expect(lines[0].tokens.map((t) => [t.text, t.tone])).toEqual([
      ["Get", "ink"],
      ["Michael", "person"],
      ["Saylor", "person"],
      ["on", "ink"],
      ["JRE", "show"],
    ]);
  });

  it("wraps at word boundaries and never splits a word", () => {
    // 10px font → 5px per char; "Get Michael" = 3+1+7 = 11 chars = 55px.
    const { lines } = wrapSegments([seg("Get "), seg("Michael Saylor", "person"), seg(" on JRE")], measure, {
      maxWidth: 60,
      maxLines: 5,
      font: { size: 10, weight: 500 },
    });
    expect(lines.map((l) => l.tokens.map((t) => t.text).join(" "))).toEqual(["Get Michael", "Saylor on", "JRE"]);
    for (const l of lines) expect(l.width).toBeLessThanOrEqual(60);
  });

  it("keeps a space between words that straddle a segment boundary", () => {
    const font = { size: 10, weight: 500 };
    const { lines } = wrapSegments([seg("Get "), seg("Michael Saylor", "person"), seg(" on "), seg("JRE", "show")], measure, {
      maxWidth: 10_000,
      maxLines: 1,
      font,
    });
    const [get, michael, , on] = lines[0].tokens;
    expect(michael.x).toBe(get.x + get.width + measure(" ", font));
    expect(on.x).toBeGreaterThan(michael.x + michael.width);
  });

  it("glues a trailing punctuation segment to the word before it", () => {
    const { lines } = wrapSegments([seg("Who do you want on "), seg("JRE", "show"), seg("?")], measure, {
      maxWidth: 10_000,
      maxLines: 2,
      font: { size: 10, weight: 500 },
    });
    const toks = lines[0].tokens;
    const q = toks[toks.length - 1];
    const jre = toks[toks.length - 2];
    expect(q.text).toBe("?");
    expect(q.x).toBe(jre.x + jre.width); // no space between
  });

  it("ellipsizes the last line when over the limit", () => {
    const { lines, truncated } = wrapSegments([seg("one two three four five six seven eight")], measure, {
      maxWidth: 45, // "one two" = 7 chars = 35px; "one two three" = 65px
      maxLines: 2,
      font: { size: 10, weight: 500 },
    });
    expect(truncated).toBe(true);
    expect(lines).toHaveLength(2);
    expect(lines[1].tokens[lines[1].tokens.length - 1].text).toBe("…");
    expect(lines[1].width).toBeLessThanOrEqual(45);
  });
});

describe("fitFontSize", () => {
  it("returns the largest size that fits and the floor when nothing does", () => {
    const segs = [seg("Get Michael Saylor on The Joe Rogan Experience")];
    // 46 chars at 0.5em/char. At 60px a line holds 23 chars, so it needs 3
    // lines; at 58px (0.5*58=29px/char, 700/29 = 24 chars) "The Joe Rogan
    // Experience" (24) fits on line 2. Three lines allowed → 60 fits.
    expect(fitFontSize(segs, measure, { maxWidth: 700, maxLines: 2, maxSize: 60, minSize: 20, weight: 500 })).toBe(58);
    expect(fitFontSize(segs, measure, { maxWidth: 700, maxLines: 3, maxSize: 60, minSize: 20, weight: 500 })).toBe(60);
    // A single 40-char word cannot wrap: needs 40*size*0.5 <= maxWidth.
    const word = [seg("x".repeat(40))];
    expect(fitFontSize(word, measure, { maxWidth: 400, maxLines: 1, maxSize: 60, minSize: 20, weight: 500 })).toBe(20);
    expect(fitFontSize(word, measure, { maxWidth: 800, maxLines: 1, maxSize: 60, minSize: 20, weight: 500 })).toBe(40);
  });
});

describe("ellipsize", () => {
  it("leaves fitting text alone and cuts with an ellipsis otherwise", () => {
    const font = { size: 10, weight: 500 };
    expect(ellipsize("Michael Saylor", measure, font, 1000)).toBe("Michael Saylor");
    const cut = ellipsize("DataRepublican (small r)", measure, font, 60);
    expect(cut.endsWith("…")).toBe(true);
    expect(measure(cut, font)).toBeLessThanOrEqual(60);
  });
});

describe("ellipsizeNameKeepTail (the leader line, the momentum sentence)", () => {
  const font = { size: 10, weight: 500 };
  const LONG = "Maximilian Alexander von Habsburg-Lothringen II"; // 47 chars = 235px at this measure
  const tail = " leads with 1,003 votes"; // 23 chars = 115px

  it("cuts the NAME and never the fact when the line is too long", () => {
    const out = ellipsizeNameKeepTail(LONG, tail, measure, font, 200);
    expect(out.tail).toBe(tail);
    expect(out.name.endsWith("…")).toBe(true);
    expect(out.name.length).toBeLessThan(LONG.length);
    expect(measure(out.name + out.tail, font)).toBeLessThanOrEqual(200);
    // The number is still there, verbatim.
    expect(out.name + out.tail).toMatch(/1,003 votes$/);
  });

  it("leaves a fitting name alone", () => {
    expect(ellipsizeNameKeepTail("Richard Heart", " leads with 1,186 votes", measure, font, 1000)).toEqual({ name: "Richard Heart", tail: " leads with 1,186 votes" });
  });

  it("degrades to just the fact when nothing of the name fits", () => {
    const out = ellipsizeNameKeepTail(LONG, tail, measure, font, 116);
    expect(out.tail).toBe(tail);
    expect(out.name).toBe("…");
  });

  it("shrinks a leaderboard name to the floor before it would ellipsize (fitFontSize, one line)", () => {
    // 24 chars: fits one line at 32 only when the budget is >= 384px; at 300px it fits at 24 (288px).
    const name = [seg("Alexandria Ocasio-Cortez")];
    expect(fitFontSize(name, measure, { maxWidth: 400, maxLines: 1, maxSize: 32, minSize: 24, weight: 600 })).toBe(32);
    expect(fitFontSize(name, measure, { maxWidth: 300, maxLines: 1, maxSize: 32, minSize: 24, weight: 600 })).toBe(24);
    // Below the floor the caller ellipsizes at 24.
    expect(fitFontSize(name, measure, { maxWidth: 200, maxLines: 1, maxSize: 32, minSize: 24, weight: 600 })).toBe(24);
    expect(ellipsize("Alexandria Ocasio-Cortez", measure, { size: 24, weight: 600 }, 200).endsWith("…")).toBe(true);
  });
});

describe("barWidths", () => {
  it("scales to the leader, floors non-zero values, keeps zero at zero", () => {
    expect(barWidths([1123, 49, 13], 300, 10)).toEqual([300, 13, 10]);
    expect(barWidths([0, 0], 300, 10)).toEqual([0, 0]);
    expect(barWidths([5, 0], 300, 10)).toEqual([300, 0]);
  });
});

describe("truncateByWord (journey axis labels, review round 3 J2)", () => {
  const font = { size: 16, weight: 500 };
  it("returns the text untouched when it fits", () => {
    expect(truncateByWord("Hard Fork", measure, font, 100)).toBe("Hard Fork");
  });
  it("cuts to whole words with NO ellipsis stub: 'Dario', never 'Dario Amo…'", () => {
    // 16px font → 8px/char; budget 60 fits 7 chars: "Dario" (5) yes, "Dario Amodei" (12) no.
    expect(truncateByWord("Dario Amodei", measure, font, 60)).toBe("Dario");
    expect(truncateByWord("Dwarkesh Podcast", measure, font, 70)).toBe("Dwarkesh");
    expect(truncateByWord("Dario Amodei", measure, font, 60)).not.toContain("…");
  });
  it("keeps as many whole words as fit", () => {
    // "The Diary Of" = 12 chars = 96px ≤ 100; adding "A" (14 chars = 112) overflows.
    expect(truncateByWord("The Diary Of A CEO with Steven Bartlett", measure, font, 100)).toBe("The Diary Of");
  });
  it("falls back to a mid-word ellipsis only when even the first word is too wide", () => {
    const out = truncateByWord("Antidisestablishmentarianism", measure, font, 60);
    expect(out.endsWith("…")).toBe(true);
    expect(measure(out, font)).toBeLessThanOrEqual(60);
  });
});

describe("fitPairSentence (generic pair line, review round 3 G1)", () => {
  const opts = { maxWidth: 400, maxSize: 22, minSize: 18, weight: 500 };
  const ellipses = (s: string) => (s.match(/…/g) ?? []).length;

  it("keeps both names whole at the max size when they fit", () => {
    const fit = fitPairSentence("Grimes", "Hard Fork", measure, opts);
    expect(fit).toEqual({ size: 22, guest: "Grimes", show: "Hard Fork" });
  });

  it("shrinks before it ellipsizes", () => {
    // "Get Michael Saylor on The Joe Rogan Experience" = 46 chars: 22px → 506 (no), 18px → 414 (no)… so pick a width where a mid size fits.
    const fit = fitPairSentence("Michael Saylor", "The Joe Rogan Experience", measure, { ...opts, maxWidth: 460 });
    expect(fit).not.toBeNull();
    expect(fit!.size).toBeLessThan(22);
    expect(fit!.guest).toBe("Michael Saylor");
    expect(fit!.show).toBe("The Joe Rogan Experience");
  });

  it("ellipsizes ONLY the longer name at the floor — never two ellipses in one sentence", () => {
    const fit = fitPairSentence("Maximilian Alexander von Habsburg-Lothringen II", "The Diary Of A CEO with Steven Bartlett", measure, { ...opts, maxWidth: 500 });
    expect(fit).not.toBeNull();
    expect(fit!.size).toBe(18);
    // The guest is the longer side; the show survives whole.
    expect(fit!.guest).toContain("…");
    expect(fit!.show).toBe("The Diary Of A CEO with Steven Bartlett");
    expect(ellipses(`Get ${fit!.guest} on ${fit!.show}`)).toBe(1);
    expect(measure(`Get ${fit!.guest} on ${fit!.show}`, { size: 18, weight: 500 })).toBeLessThanOrEqual(500);
  });

  it("ellipsizes the SHOW when the show is the longer side", () => {
    const fit = fitPairSentence("Grimes", "Comprehensible Russian Podcast | Learn Russian with Max", measure, { ...opts, maxWidth: 300 });
    expect(fit).not.toBeNull();
    expect(fit!.guest).toBe("Grimes");
    expect(fit!.show).toContain("…");
    expect(ellipses(`Get ${fit!.guest} on ${fit!.show}`)).toBe(1);
  });

  it("returns null when even the shorter name plus the scaffold leaves no budget — the marks carry the pair, never a second ellipsis", () => {
    // Shorter side + "Get  on " = 47 chars = 423px at 18px; 400 − 423 < 40.
    const fit = fitPairSentence("Maximilian Alexander von Habsburg-Lothringen II", "The Diary Of A CEO with Steven Bartlett", measure, opts);
    expect(fit).toBeNull();
  });
});
