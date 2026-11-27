/**
 * How many podcasts onboarding's Continue needs (the speaker step has no minimum: "pick as many
 * as you like"). Three, unchanged, whenever three or
 * more can be picked; only when fewer exist does it take all that do, so a fan is never stuck on a
 * step they cannot finish. "Can be picked" is the grid once fully read (no more pages), plus what
 * the fan already follows or added by search. While the grid is still reading it is three.
 */
export const MIN_PICKS = 3;

export interface PickSupply {
  /** Distinct rows the fan can pick: the grid's and the ones already picked. */
  available: number;
  /** The grid has answered and has no more pages. */
  settled: boolean;
}

export function picksNeeded({ available, settled }: PickSupply): number {
  return settled ? Math.min(MIN_PICKS, available) : MIN_PICKS;
}

interface PickCopy {
  verb: string;
  one: string;
  many: string;
  later: string;
}

export const PODCAST_PICKS: PickCopy = { verb: "Select", one: "podcast", many: "podcasts", later: "You can always select more or change this later." };

/**
 * The step's line under its title when fewer than three can be picked; null otherwise, and the
 * step keeps its own "at least 3" line.
 */
export function fewerPicksLine(copy: PickCopy, supply: PickSupply): string | null {
  if (picksNeeded(supply) >= MIN_PICKS) return null;
  const { available } = supply;
  if (available === 0) return `No ${copy.many} to pick from yet. Search for one, or continue.`;
  const these = available === 1 ? `the ${copy.one}` : `the ${available} ${copy.many}`;
  return `${copy.verb} ${these} here, or search for more. ${copy.later}`;
}

/**
 * The footer's count beside the picks: how many are still needed ("Pick 3", "Pick 2 more"), then how
 * many are picked ("4 picked"). Null when nothing is needed and nothing is picked (the speaker step).
 */
export function pickCountLine(picked: number, needed: number): string | null {
  if (picked < needed) return picked === 0 ? `Pick ${needed}` : `Pick ${needed - picked} more`;
  return picked > 0 ? `${picked} picked` : null;
}
