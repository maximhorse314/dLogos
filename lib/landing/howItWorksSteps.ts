/*
 * The landing's three steps — pure (no React), split out of `HowItWorks.tsx`
 * (which re-exports them) so Server Components can import the one definition.
 */

export type GlyphKind = "nominate" | "rally" | "dialogue";

export interface Step {
  number: string;
  title: string;
  body: string;
  glyph: GlyphKind;
}

/**
 * THE CANONICAL THREE STEPS, exported because a second surface renders them.
 *
 * The fan dashboard's zero-state (`prototypes/fan-home/components/EmptyState.tsx`) explained
 * the same loop in its own words -- "Vote / Rally / It airs" against this file's "Nominate /
 * Rally / Dialogue" -- so a fan who signed up off the landing page met a different account of
 * how the product works the moment they landed inside it. One loop, one description: the two
 * surfaces import this array and differ only in how they DRAW a step (this page uses the big
 * artwork glyphs, the dashboard uses small lucide icons in a card).
 */
export const HOW_IT_WORKS_STEPS: Step[] = [
  {
    number: "01",
    title: "Nominate",
    body: "Pick a guest, pick a show, write the case. Under a minute.",
    glyph: "nominate",
  },
  {
    number: "02",
    title: "Rally",
    body: "Share with friends and communities. The more fans rally, the higher it climbs.",
    glyph: "rally",
  },
  {
    number: "03",
    title: "Dialogue",
    body: "Every vote, share, and boost improves the odds the conversation comes to life.",
    glyph: "dialogue",
  },
];

