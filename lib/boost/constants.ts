// BLD-2138: Nomination boost slider — discrete dollar steps.
// Slider snaps to these values; index → amount.
export const BOOST_AMOUNT_STEPS_USD = [
  1, 2, 3, 5, 8,
  10, 15, 20, 25, 30,
  40, 50, 60, 70, 80, 90,
  100, 150, 200, 250, 300, 350, 400, 450, 500,
  550, 600, 650, 700, 750, 800, 850, 900, 950, 1000,
] as const;

export const BOOST_DEFAULT_INDEX = BOOST_AMOUNT_STEPS_USD.indexOf(5);

// Chip-in step (post-vote EngageModal) suggested default.
export const CHIPIN_SUGGESTED_USD = 8;
export const CHIPIN_DEFAULT_INDEX = BOOST_AMOUNT_STEPS_USD.indexOf(CHIPIN_SUGGESTED_USD);

export const BOOST_MIN_USD = BOOST_AMOUNT_STEPS_USD[0];
export const BOOST_MAX_USD = BOOST_AMOUNT_STEPS_USD[BOOST_AMOUNT_STEPS_USD.length - 1];

/*
 * WIDENED for the boost takeover's custom-amount field (t123): any whole-dollar
 * amount inside the ladder's own bounds, not only the 35 slider steps. The DB
 * CHECK caps at $1,000 and the old preset-only rule was the API's, so every
 * previously valid amount stays valid — the slider is a subset of this range.
 */
export function isValidBoostAmountCents(amountCents: number): boolean {
  if (!Number.isInteger(amountCents)) return false;
  if (amountCents % 100 !== 0) return false;
  const dollars = amountCents / 100;
  return dollars >= BOOST_MIN_USD && dollars <= BOOST_MAX_USD;
}

// Reach estimate — $1 ≈ 100 people, grows super-linearly so $5 ≈ 741.
// Exponent picked so the design-mock value at $5 lands on 741.
export function estimateBoostReach(amountUsd: number): number {
  if (amountUsd <= 0) return 0;
  return Math.round(100 * Math.pow(amountUsd, 1.2444));
}

// Chip-in "Impact" bar. Goal sits just above the current contribution count so
// the bar always reads near-full (4→5, 55→60); zero gets a fixed goal of 5.
export function computeImpactGoal(count: number): number {
  if (count <= 0) return 5;
  return count + Math.max(1, Math.round(count * 0.09));
}

// Percent fill for the Impact bar. Zero shows a small token sliver so the bar
// isn't visually empty; otherwise count/goal, clamped to 100.
export function impactFillPct(count: number): number {
  if (count <= 0) return 6;
  const goal = computeImpactGoal(count);
  return Math.min(100, Math.round((count / goal) * 100));
}
