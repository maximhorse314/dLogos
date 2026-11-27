/**
 * Canvas Share candidates — the delphi palette, mirrored for the canvas.
 *
 * A canvas cannot read CSS custom properties, so the values below are COPIED
 * from `components/explore-delphi/explore.module.css` (`.root` light and
 * `:global(.dark) .root` dark). The mirror is pinned by
 * `__tests__/palette.test.ts`, which parses that stylesheet and asserts every
 * token here still matches, so the two cannot drift silently. Never edit the
 * stylesheet from here (j423): fix the mirror.
 *
 * The three MARK gradients (gold ring for people, violet plate for shows, teal
 * hex for fans) are the app-wide recipes from `draw-default.ts` /
 * `PodcastGradientBorder` / `HexagonVoterAvatar`, identical in both themes:
 * they are marks, not the accent (d11).
 */

export type CandidateTheme = "light" | "dark";

export interface CandidatePalette {
  theme: CandidateTheme;
  /** --paper */
  paper: string;
  /** --surface */
  surface: string;
  /** --surface2 */
  surface2: string;
  /** --ink */
  ink: string;
  /** --ink-muted */
  inkMuted: string;
  /** --faint */
  faint: string;
  /** --accent: the brand violet, used as a FILL (CTA) in both themes. */
  accent: string;
  /** --accent-strong: violet as TEXT ink (a show's name in a headline). */
  accentStrong: string;
  /** --accent-glow */
  accentGlow: string;
  /** --gold-ink: gold as TEXT (chrome, ranks, initials; a person's name in DARK only). */
  goldInk: string;
  /**
   * The ink a PERSON's name is set in: GOLD in both themes (Ankit, wave 3,
   * reversing the phase-2 light-ink ruling). Light: --gold-ink #947845
   * (3.88:1 on paper, AA-large ONLY — so gold text is floored at
   * `GOLD_TEXT_MIN_SIZE`: below 24px the person tone paints in --ink instead,
   * enforced in `drawRichText` and pinned by `goldFloor.test.ts`). Dark:
   * --gold-ink (10.9:1; the same floor applies so the two themes agree on
   * which lines are gold). The person=gold / show=violet grammar.
   */
  nameInk: string;
  /** --placeholder: the fill behind fallback initials (the register's mark recipe). */
  placeholder: string;

  /** --hairline */
  hairline: string;
  /** --hairline-strong */
  hairlineStrong: string;
  /** --wash */
  wash: string;
  /**
   * Secondary text. In light this is --faint (4.99:1 on paper), NOT --ink-muted
   * (4.21:1, below AA for the small type a card sets it in); in dark --ink-muted
   * clears easily (7.6:1). Measured, not chosen by eye.
   */
  mutedText: string;
  /**
   * The CTA fill: the brand violet in both themes, white label at >= 26px
   * semibold (3.82:1, AA for large text, the same pair every CTA in the app
   * ships). Swap to `accentStrong` here if Ankit wants 4.5:1 at any size.
   */
  ctaFill: string;
  /** Text on top of an `accent` fill. */
  onAccent: string;
  /** Text on top of a `goldFill` chip. */
  onGold: string;
  /**
   * A BENEFICIARY's name as text: the product's beneficiary blue (`--benef-ink`
   * in the nominate flow, the #4a8dff family on /for-beneficiaries). Light
   * #2f63c4 is 5.3:1 on paper; dark #8db4ff is 8.6:1. A canvas-only field, like
   * `onAccent` and `onGold`, so it is not in the stylesheet mirror.
   */
  causeInk: string;
}

/** --gold-fill, the same in both themes: ring / chip fill only, never text on paper. */
export const GOLD_FILL = "#ffcc5f";

/** The vote card's bright name gold (vote-card-3), shared so the ask poster's name matches it exactly. */
export const VOTE_GOLD = { light: "#C0830D", dark: "#F0C265" } as const;

/**
 * Gold TEXT never renders below this size. Gold-ink is 3.88:1 on light paper —
 * AA for LARGE text only (≥24px) — so any text token that would paint gold at
 * a smaller fitted size falls to --ink instead (drawRichText demotes the
 * person tone; drawLine sites simply never pass gold below the floor). Mark
 * initials are artwork inside a clipped mark, not text tokens, and are exempt.
 */
export const GOLD_TEXT_MIN_SIZE = 24;

export const GOLD_RING_STOPS = ["#947845", "#ffcc5f", "#e0c995"] as const;
export const VIOLET_PLATE_STOPS = ["#a78bfa", "#7c3aed", "#6d28d9"] as const;
export const TEAL_HEX_STOPS = ["#5eead4", "#14b8a6", "#0d9488"] as const;
/**
 * The BENEFICIARY ring (the pledge cause card): the product's beneficiary blue
 * family, as a ramp the way the gold ring and the violet plate are. People are
 * gold, shows violet, fans teal, causes blue (the about page's own order).
 */
export const CAUSE_RING_STOPS = ["#9cc2ff", "#4a8dff", "#2f63c4"] as const;

/** The vote card's pill button (vote-card-3): the brand violet as a top-to-bottom ramp. */
export const CTA_PILL_STOPS = ["#9078FF", "#7359F0"] as const;

/**
 * The fan-hex recipe, copied from the app's HexagonFanStack molecule
 * (`components/ui/molecules/HexagonFanStack/HexagonFanStack.tsx`, uncommitted
 * on the main checkout; per Ankit THE default fan treatment app-wide).
 * Converge on the molecule's exported constants when it lands on develop
 * (docs/tech-debt.md). Ring: 165deg with the mid stop at 48%. Core: the
 * initials fallback field, 150deg. Initials ink: the molecule's near-white.
 */
export const HEX_RING_STOPS = [
  { offset: 0, color: "#5eead4" },
  { offset: 0.48, color: "#14b8a6" },
  { offset: 1, color: "#0d9488" },
] as const;
export const HEX_CORE_STOPS = ["#0f766e", "#12403b"] as const;
export const HEX_INITIALS_INK = "#d7fdf4";

const LIGHT: CandidatePalette = {
  theme: "light",
  paper: "#fbf6f0",
  surface: "#f5efe7",
  surface2: "#f0e9e0",
  ink: "#251633",
  inkMuted: "#7e7287",
  faint: "#6f677e",
  accent: "#826bff",
  accentStrong: "#5b41d6",
  accentGlow: "rgba(130, 107, 255, 0.39)",
  goldInk: "#947845",
  nameInk: "#947845",
  placeholder: "#e5ddd0",
  hairline: "rgba(52, 34, 73, 0.1)",
  hairlineStrong: "rgba(52, 34, 73, 0.22)",
  wash: "rgba(52, 34, 73, 0.05)",
  mutedText: "#6f677e",
  ctaFill: "#826bff",
  onAccent: "#ffffff",
  onGold: "#251633",
  causeInk: "#2f63c4",
};

const DARK: CandidatePalette = {
  theme: "dark",
  paper: "#0e0b16",
  surface: "#171226",
  surface2: "#1d1730",
  ink: "#f1ecf7",
  inkMuted: "#a89dba",
  faint: "#9c91b0",
  accent: "#826bff",
  accentStrong: "#a594ff",
  accentGlow: "rgba(130, 107, 255, 0.45)",
  goldInk: "#e3bd6a",
  nameInk: "#e3bd6a",
  placeholder: "#251d3a",
  hairline: "rgba(255, 255, 255, 0.1)",
  hairlineStrong: "rgba(255, 255, 255, 0.22)",
  wash: "rgba(255, 255, 255, 0.06)",
  mutedText: "#a89dba",
  ctaFill: "#826bff",
  onAccent: "#ffffff",
  onGold: "#251633",
  causeInk: "#8db4ff",
};

export function paletteFor(theme: CandidateTheme): CandidatePalette {
  return theme === "dark" ? DARK : LIGHT;
}

// ─── CTA styles (admin-configurable, Ankit's ask) ─────────────────────────

/**
 * The five CTA styles an admin may pick per card. "primary" is each family's
 * default (the delphi violet button); "gold" and "goldOutline" are the
 * marketing team's two button languages (solid gold pill / gold-bordered box,
 * see .superpowers/marketing-refs); "secondary" is the app's soft-fill button
 * (PR #2086's values, verbatim); "none" draws no button and reflows nothing.
 */
export type CtaStyle = "primary" | "gold" | "goldOutline" | "secondary" | "none";

export const CTA_STYLES: readonly CtaStyle[] = ["primary", "gold", "goldOutline", "secondary", "none"];

/**
 * Which end of the footer the button sits at (Ankit's ask: "we need more with
 * the vote/CTA button in center alignment, left aligned is good as a
 * customizable option by admin").
 *
 * A pure POSITION, deliberately not a style: a centred button is the same
 * button, and folding the two into one enum would multiply five styles by two
 * alignments into ten values an admin has to read. The site label does not
 * move with it — it is the card's footer rule, not part of the CTA.
 */
export type CtaAlign = "left" | "center";

export const CTA_ALIGNS: readonly CtaAlign[] = ["left", "center"];

export interface CtaColors {
  /** A flat fill, the gold gradient's stops, or null (outline styles paint no fill). */
  fill: string | readonly string[] | null;
  label: string;
  /** A 1.5px border, outline styles only. */
  border?: string;
}

/**
 * The colour half of a CTA style, per theme; geometry (radius, glow) lives in
 * the draw. Decided here so the table is pinned in jest without a canvas:
 *
 * - gold: the register's ring triple as the pill fill, ink label (#251633 on
 *   the triple's worst stop #947845 is 3.6:1, AA-large at 26px/600; the label's
 *   midband sits on #ffcc5f at ~8.6:1). Self-contained artwork, same both themes.
 * - goldOutline (dark): near-black ink fill, gold border + label, matching
 *   "image (15) 1.png". (light): gold-on-paper fails AA as a fill label, so
 *   border + label are gold-INK #947845 on a transparent fill (3.88:1 on
 *   paper, a bordered large-text label).
 * - secondary: PR #2086's soft fill, values verbatim, no border.
 */
export function ctaColors(p: CandidatePalette, style: Exclude<CtaStyle, "none">): CtaColors {
  switch (style) {
    case "primary":
      return { fill: p.ctaFill, label: p.onAccent };
    case "gold":
      return { fill: GOLD_RING_STOPS, label: p.onGold };
    case "goldOutline":
      return p.theme === "dark"
        ? { fill: "rgba(10, 7, 18, 0.55)", label: GOLD_FILL, border: GOLD_FILL }
        : { fill: null, label: p.goldInk, border: p.goldInk };
    case "secondary":
      return p.theme === "dark" ? { fill: "#221B33", label: "#F1ECF7" } : { fill: "#EFE7DC", label: "#251633" };
  }
}

/**
 * The stylesheet token each palette field mirrors. Exported for the drift
 * test; also documents which values are the app's and which are ours
 * (`onAccent` / `onGold` are canvas-only choices, not stylesheet tokens).
 */
export const PALETTE_TOKEN_SOURCE: Partial<Record<keyof CandidatePalette, string>> = {
  paper: "--paper",
  surface: "--surface",
  surface2: "--surface2",
  ink: "--ink",
  inkMuted: "--ink-muted",
  faint: "--faint",
  accent: "--accent",
  accentStrong: "--accent-strong",
  accentGlow: "--accent-glow",
  goldInk: "--gold-ink",
  placeholder: "--placeholder",
  hairline: "--hairline",
  hairlineStrong: "--hairline-strong",
  wash: "--wash",
};
