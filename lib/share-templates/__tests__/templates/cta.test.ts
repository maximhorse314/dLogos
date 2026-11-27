/**
 * The admin-configurable CTA: resolution, normalization, the fit rule, the
 * per-theme colour table, and a source scan proving every family draws its
 * button through the ONE `drawCta` (via `drawFooter`) with the data's `cta`.
 */

import fs from "fs";
import path from "path";
import { templateFile, templateFileNames } from "./templateFiles";
import { CTA_NOMINATE, CTA_VOTE, normalizeCtaLabel, resolveCta } from "../../shared/copy";
import { fitCtaLabel, type Measure } from "../../shared/layout";
import { CTA_STYLES, GOLD_FILL, GOLD_RING_STOPS, ctaColors, paletteFor, type CtaStyle } from "../../shared/palette";

const DRAW_FILES = [
  "draw-nomination.ts",
  "draw-nomination-outcome.ts",
  "draw-nomination-journey.ts",
];

/**
 * The families redrawn to the 2026-10 designs. The designs carry no button, so
 * these draw none whatever the admin CTA says; what they keep from the data's
 * cta is the printed share link, through the one drawShareLink.
 */
const REDESIGN_FILES = [
  "draw-nomination-voices.ts",
  "draw-nomination-question.ts",
  "draw-nomination-catalyst.ts",
  "draw-nomination-milestone.ts",
  "draw-nomination-generic.ts",
  "draw-nomination-invitation.ts",
  "draw-pledge-founding.ts",
  "draw-pledge-card.ts",
  "draw-nomination-print.ts",
  "draw-speaker.ts",
  "draw-speaker-momentum.ts",
  "draw-speaker-redesign.ts",
  "draw-podcast.ts",
  "draw-podcast-leaderboard.ts",
];

describe("the 2026-10 redesigned families print the link and draw no button", () => {
  const sources = REDESIGN_FILES.map((f) => ({ file: f, src: fs.readFileSync(templateFile(f), "utf-8") }));

  it("each prints the data's share link and never reaches drawFooter or drawCta", () => {
    for (const { file, src } of sources) {
      expect(`${file}: ${/drawShareLink\(ctx, ink, d\.cta\)/.test(src)}`).toBe(`${file}: true`);
      expect(`${file}: ${/drawFooter\(|drawStackedFooter\(|drawCta\(/.test(src)}`).toBe(`${file}: false`);
    }
  });
});

describe("every family draws its CTA through the one helper", () => {
  const sources = DRAW_FILES.map((f) => ({ file: f, src: fs.readFileSync(templateFile(f), "utf-8") }));

  it("each draw file ends in drawFooter with the data's cta (a family default style is the optional last arg)", () => {
    // RESTATED (vote-card-3): the vote card ends in the shared STACKED footer
    // (centred pill + centred site label), which resolves the data's cta the
    // same way and draws through the same drawCta. The invariant is unchanged:
    // every family hands its button to draw-shared with `d.cta`.
    // RESTATED (poster invitation/generic): a family may also name its default ALIGNMENT, the way the rally
    // poster centres its button; style + align are the two optional trailing args.
    const footer = /drawFooter\(ctx, p, [^)]*?d\.cta(, "[a-zA-Z]+"){0,2}\)|drawStackedFooter\(ctx, p, [A-Z_]+, d\.cta, \{/;
    for (const { file, src } of sources) {
      expect(`${file}: ${footer.test(src)}`).toBe(`${file}: true`);
    }
  });

  it("confirmed and episode-live default to NO button; every other family to primary", () => {
    const outcome = sources.find((f) => f.file === "draw-nomination-outcome.ts")!.src;
    expect(outcome).toMatch(/drawNominationConfirmed[\s\S]*?drawFooter\(ctx, p, CTA_VOTE, d\.cta, "none"\)/);
    expect(outcome).toMatch(/drawNominationEpisode[\s\S]*?drawFooter\(ctx, p, CTA_WATCH, d\.cta, "none"\)/);
    // Video (the last function in the file) keeps the primary Vote.
    expect(outcome.slice(outcome.indexOf("drawNominationVideo"))).toMatch(/drawFooter\(ctx, p, CTA_VOTE, d\.cta\)/);
    for (const { file, src } of sources.filter((f) => f.file !== "draw-nomination-outcome.ts")) {
      // An explicit "primary" (spelled out only so a centred alignment can follow it) is still primary.
      expect(`${file}: ${/drawFooter\(ctx, p, [^)]*d\.cta, "(?!primary")/.test(src)}`).toBe(`${file}: false`);
    }
  });

  // RETIRED (2026-10 redesign): T4 pinned the Vote-vs-Nominate ask of the two
  // global cards (pd.jpg / sd.jpg). Both now draw no button, so there is no
  // ask to decide; the known-zero rule lives on in their text instead
  // ("No guests nominated yet", "Where do fans want {speaker}?"), pinned in
  // redesignCards.test.ts.

  it("no family carries its own button code: drawCta is called only by draw-shared's footer", () => {
    for (const { file, src } of sources) {
      expect(`${file}: ${/drawCta\(/.test(src)}`).toBe(`${file}: false`);
    }
    const shared = fs.readFileSync(templateFile("draw-shared.ts"), "utf-8");
    // RESTATED: the call moved into `drawFooterCta`, which `drawFooter` now
    // delegates to (the podium composition needs the button without the site
    // label). The invariant is unchanged and is what this asserts — the ONE
    // `drawCta` call in the tree is still draw-shared's.
    expect(shared).toMatch(/drawCta\(ctx, p, \{\s*label: resolved\.label,\s*style: resolved\.style/);
    expect(shared.match(/drawCta\(ctx, p, \{/g)).toHaveLength(1);
  });
});

describe("resolveCta: absent falls to the family default, none survives, labels normalize", () => {
  it("null / undefined is the family's own CTA (its default style and label)", () => {
    // RESTATED: a resolved CTA now carries its ALIGNMENT too (Ankit's centred
    // variants). Absent means the FAMILY's default, which is left for every
    // family that does not pass one.
    expect(resolveCta(null, CTA_VOTE)).toEqual({ label: "Vote", style: "primary", align: "left" });
    expect(resolveCta(undefined, CTA_NOMINATE)).toEqual({ label: "Nominate", style: "primary", align: "left" });
    // The outcome families pass "none" as their default: no button unless the
    // admin picks one, and an admin pick still wins.
    expect(resolveCta(null, CTA_VOTE, "none")).toEqual({ label: "Vote", style: "none", align: "left" });
    expect(resolveCta({ label: "Watch", style: "gold" }, CTA_VOTE, "none")).toEqual({ label: "Watch", style: "gold", align: "left" });
  });

  it("a chosen style keeps the default label when the label normalizes to nothing", () => {
    expect(resolveCta({ label: "", style: "gold" }, CTA_VOTE)).toEqual({ label: "Vote", style: "gold", align: "left" });
    expect(resolveCta({ label: "  \n ", style: "goldOutline" }, CTA_NOMINATE)).toEqual({ label: "Nominate", style: "goldOutline", align: "left" });
  });

  it("free text renders verbatim apart from trimmed edges and collapsed newlines", () => {
    expect(resolveCta({ label: "  Back this pairing \n today ", style: "secondary" }, CTA_VOTE)).toEqual({
      label: "Back this pairing today",
      style: "secondary",
      align: "left",
    });
    // The marketing card's own uppercase label survives untouched.
    expect(normalizeCtaLabel("VOTE FOR THIS DIALOGUE")).toBe("VOTE FOR THIS DIALOGUE");
    expect(normalizeCtaLabel("Add your vote")).toBe("Add your vote");
  });

  it("none survives resolution (the footer then draws no button)", () => {
    expect(resolveCta({ label: "ignored", style: "none" }, CTA_VOTE).style).toBe("none");
  });
});

describe("the fit rule: grow, step down ONCE, only then ellipsize", () => {
  // 12px per character at size 26, scaled linearly with size.
  const measure: Measure = (text, font) => text.length * 12 * (font.size / 26);
  const opts = { size: 26, stepSize: 21, weight: 600, padX: 35, maxWidth: 420 };

  it("a preset label fits at full size and the pill hugs it", () => {
    const fit = fitCtaLabel("Vote", measure, opts);
    expect(fit).toEqual({ label: "Vote", size: 26, width: 4 * 12 + 70 });
  });

  it("a long label steps the size down once before anything is cut", () => {
    // 30 chars: 360 + 70 = 430 > 420 at 26; at 21 it is 291 + 70 = 361.
    const long = "Back this conversation nowsoon";
    expect(long).toHaveLength(30);
    const fit = fitCtaLabel(long, measure, opts);
    expect(fit.size).toBe(21);
    expect(fit.label).toBe(long);
    expect(fit.width).toBeLessThanOrEqual(420);
  });

  it("past the stepped size the label is ellipsized at the max width, never wider", () => {
    const fit = fitCtaLabel("A label far too long for any pill at any size we allow", measure, opts);
    expect(fit.size).toBe(21);
    expect(fit.label).toMatch(/…$/);
    expect(fit.width).toBe(420);
  });
});

describe("the style -> colour table, per theme", () => {
  const light = paletteFor("light");
  const dark = paletteFor("dark");

  it("carries exactly the five styles", () => {
    expect(CTA_STYLES).toEqual(["primary", "gold", "goldOutline", "secondary", "none"]);
  });

  it("primary is the brand violet with a white label in both themes", () => {
    for (const p of [light, dark]) expect(ctaColors(p, "primary")).toEqual({ fill: "#826bff", label: "#ffffff" });
  });

  it("gold is the register's ring triple with the dark ink label, both themes (self-contained artwork)", () => {
    for (const p of [light, dark]) expect(ctaColors(p, "gold")).toEqual({ fill: GOLD_RING_STOPS, label: "#251633" });
  });

  it("goldOutline: gold border + label on near-black in dark; gold-INK on transparent in light (gold-on-paper fails AA)", () => {
    expect(ctaColors(dark, "goldOutline")).toEqual({ fill: "rgba(10, 7, 18, 0.55)", label: GOLD_FILL, border: GOLD_FILL });
    expect(ctaColors(light, "goldOutline")).toEqual({ fill: null, label: "#947845", border: "#947845" });
  });

  it("secondary is PR #2086's soft fill, values verbatim, no border", () => {
    expect(ctaColors(light, "secondary")).toEqual({ fill: "#EFE7DC", label: "#251633" });
    expect(ctaColors(dark, "secondary")).toEqual({ fill: "#221B33", label: "#F1ECF7" });
  });

  it("every drawable style names a label colour; only outline styles carry a border", () => {
    for (const p of [light, dark]) {
      for (const style of CTA_STYLES.filter((s): s is Exclude<CtaStyle, "none"> => s !== "none")) {
        const c = ctaColors(p, style);
        expect(c.label).toBeTruthy();
        expect(c.border !== undefined).toBe(style === "goldOutline");
      }
    }
  });
});
