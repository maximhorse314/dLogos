/**
 * THE ONE PLACE EITHER MONEY BUTTON GETS ITS COLOUR.
 *
 * Pledge and Boost each appear on three surfaces — the voted card's backing row, the boost
 * card, the pledge card — and each surface coloured them itself. That is how the same act
 * ended up gold on one card and violet on another, and how a pledge button's gold could be
 * described in a comment on a surface that never painted it.
 *
 * GOLD IS PLEDGE, BLUE IS BOOST, and a fan learns the pair once. The two are coloured apart
 * because they are not variants of one act: a pledge saves a card and is charged only if the
 * episode is confirmed, a boost is charged today. Colour is the cue; each surface's own
 * tooltip or sentence is the explanation.
 *
 * COLOUR ONLY. Geometry — height, radius, the info glyph, a card CTA's shadow — belongs to
 * the surface, because a rail button and a full-width card CTA are not the same shape. What
 * must never differ is which colour means which act.
 */

/**
 * THE GOLD (round 3, 2026-10-07): the product owner asked for "a bit of shine, more gold,
 * a subtle glow" over the flat fill round 2 settled on. Round 2's lesson still holds (one
 * confident saturated fill, never a pale wash), so the fill stays opaque and vivid; what
 * changed is that it is now a MATERIAL: a top-lit gradient, a lit edge and a gold rim,
 * defined once as `.pledge-gold` in styles/global.css (plain CSS, so no content set can
 * purge it). The transparent border keeps this control's box metrics identical to boost's.
 */
export const BACKING_FILL_PLEDGE = "border border-transparent pledge-gold";

/**
 * The Pledges section's own button: the same gold plus `.pledge-gold-glow`, a soft glow and
 * a slow pass of light (off under reduced motion). Only the section's big button wears it,
 * so a rail or step button never competes with it.
 */
export const BACKING_FILL_PLEDGE_HERO = `${BACKING_FILL_PLEDGE} pledge-gold-glow`;

/** A pale wash with deep blue ink: filled enough to hold its place beside Pledge, quiet
 *  enough that it does not compete with it. */
export const BACKING_FILL_BOOST = [
  "border border-[rgba(2,132,199,0.28)] bg-[#E3EEF7] text-[#215D86]",
  "dark:border-[rgba(56,189,248,0.3)] dark:bg-[rgba(56,189,248,0.14)] dark:text-[#8FCDF0]",
  "hover:bg-[#D5E5F2] dark:hover:bg-[rgba(56,189,248,0.2)]",
].join(" ");
