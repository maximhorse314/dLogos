/**
 * The 2026-10 vote card (draw-nomination-vote.ts), through the real draw
 * dispatch: what text lands on the canvas. A recording context stands in for
 * canvas; widths are 0.5em per glyph, enough for the fit and wrap logic.
 */

import { drawCandidate } from "../../render";
import type { CandidateTheme } from "../../shared/palette";
import type { NominationCardData, NominationTone } from "../../shared/types";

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

const base: NominationCardData = {
  guest: { name: "Michael Saylor", imageUrl: null },
  podcast: { name: "The Joe Rogan Experience", imageUrl: null },
  votes: 333,
  recentVoters: [{ name: "John Carmack", imageUrl: null }],
  cta: { label: "Vote now", style: "primary", siteLabel: "dlogos.xyz/d/michael-on-joe-rogan-experience" },
} as NominationCardData;

function draw(tone: NominationTone, theme: CandidateTheme = "light", over: Partial<NominationCardData> = {}) {
  const { ctx, texts } = recorder();
  drawCandidate(ctx, { kind: "nomination-default", data: { ...base, ...over, tone } }, theme, { wordmark: null });
  return texts.join(" ");
}

describe("the 2026-10 vote card", () => {
  it.each(["default", "rally", "casual", "hype"] as const)("%s: no button even when the admin CTA asks for one, the short link printed", (tone) => {
    for (const theme of ["light", "dark"] as const) {
      const out = draw(tone, theme);
      expect(out).not.toContain("Vote now");
      expect(out).not.toContain("Make This Happen");
      expect(out).toContain("dlogos.xyz/d/michael-on-joe-rogan-experience");
    }
  });

  it("speaks each tone's design words", () => {
    expect(draw("rally")).toContain("The fans are speaking: Michael Saylor on The Joe Rogan Experience");
    expect(draw("casual")).toContain("Who else wants Michael Saylor on");
    expect(draw("hype")).toContain("happen");
  });

  it("puts the count chip on the vote layout only, and only above the small-count floor", () => {
    expect(draw("default")).toContain("VOTES");
    expect(draw("rally")).toContain("333");
    expect(draw("casual")).not.toContain("VOTES");
    expect(draw("default", "light", { votes: 4 })).not.toContain("VOTES");
  });

  it("falls back to dlogos.xyz without a short link", () => {
    expect(draw("default", "light", { cta: { label: "", siteLabel: null } })).toContain("dlogos.xyz");
  });

  it("leaves thoughtful on the older artwork, which still draws its button", () => {
    expect(draw("thoughtful")).toContain("Vote now");
  });
});
