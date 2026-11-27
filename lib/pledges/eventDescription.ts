/**
 * R8's OTHER HALF: the fan-facing render map for event descriptions already written.
 *
 * `podcast_pledge_events.description` is rendered VERBATIM to a backer on the pledges dashboard
 * timeline, and the pre-P4 expiry sweeper wrote one containing an em dash:
 *
 *   'Later charge expired — episode did not ship within the conditional window.'
 *
 * (`20260409000001`:62.) So that is a live d7 violation on a fan-facing surface, not a comment.
 *
 * IT HAS TO BE FIXED AT BOTH ENDS BECAUSE THE TABLE IS APPEND-ONLY. Track A replaced the sweeper so
 * nothing writes it again; history cannot be edited, so the rows already in the table are mapped
 * here at render time. Two small pieces, one seam, stated at both ends.
 *
 * WHY AN EXACT-STRING MAP RATHER THAN A CHARACTER SWEEP. Replacing every em dash in every
 * description would be a smaller diff and the wrong tool: these strings are a written record, and a
 * blanket rewrite would silently reword any future one, including one whose punctuation is
 * deliberate. An exact match rewrites exactly the sentence we know about and leaves everything else
 * as it was recorded. A new offender is a new entry, which is also a prompt to fix its writer.
 */

/**
 * Keyed by the EXACT historical string, including its em dash. The replacement is the same sentence
 * the rewritten sweeper now writes, so a fan reading two pledges' timelines sees one wording.
 */
const HISTORICAL_DESCRIPTIONS: ReadonlyMap<string, string> = new Map([
  [
    "Later charge expired — episode did not ship within the conditional window.",
    "Later charge expired. The episode did not ship within the conditional window.",
  ],
  /**
   * "Contract" IS INTERNAL VOCABULARY (P5-R11). `podcast_pledges` is modelled as a contract and the
   * type is called `PledgeContract`, which is the right word inside the system and the wrong one on
   * a timeline a backer reads: the fan made a pledge, and the first row of their own history should
   * say so.
   *
   * UNLIKE THE ENTRY ABOVE, THIS ONE IS NOT ONLY HISTORICAL. `lib/pledging/service.ts` still writes
   * the stored string on every new pledge, so this map is what the fan reads until that writer is
   * changed. Mapping at display time is deliberate rather than a stopgap: the events table is
   * append-only, so a rename at the writer would leave every existing pledge's timeline saying the
   * old thing, and the two would have to be reconciled here anyway.
   */
  ["Pledge contract created.", "Pledge created."],
]);

/**
 * The sentence to show a fan for a stored event description.
 *
 * Total and order-preserving: anything unmapped is returned untouched, so this can sit on the
 * render path of every event without deciding what any other row says.
 */
export function renderPledgeEventDescription(description: string | null | undefined): string {
  if (!description) return "";
  return HISTORICAL_DESCRIPTIONS.get(description) ?? description;
}

/** Exported for the test, so the map's coverage is asserted rather than described. */
export const HISTORICAL_EVENT_DESCRIPTION_KEYS = Array.from(HISTORICAL_DESCRIPTIONS.keys());
