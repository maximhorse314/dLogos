/**
 * EVERY SENTENCE THE PASSIVE PLEDGE-DISPLAY SURFACES SAY, IN ONE PLACE (P6a U2-U4).
 *
 * The discovery chip on a nomination card, the per-row total on the two
 * leaderboards, and the show- and speaker-level aggregates. They are not the
 * nomination page's Pledges section (that has its own module) and they are not
 * the pledge flow (that has `copy.ts`) -- they are the passive surfaces a fan
 * reads while browsing, and P6a's first law governs all of them: **hidden at
 * zero**. Nothing here has an empty state, because none of these surfaces
 * mounts when there is no money.
 *
 * WHY A THIRD MODULE RATHER THAN A THIRD NET. `lib/pledging/copy.ts` is
 * pledging's MECHANISM, restated verbatim by a legal artifact and six emails.
 * `components/nomination/nominationPledgeCopy.ts` is the nomination page's own
 * surfaces. These strings belong to neither, and P5's F6 ruling is explicit
 * that a second REGISTER NET is the defect -- not a second data module. So this
 * module exports data and `collectPledgeDiscoveryCopy()` hands it to the ONE
 * net in `lib/pledging/__tests__/copyRegister.test.ts`. Components import from
 * here and own no literals, because a string a component cannot export is a
 * string the net cannot see.
 *
 * D7, AND THE ONE PLACE IT IS SATISFIED DIFFERENTLY.
 * "A total never renders without its count, because an amount without its count
 * reads as one whale."
 *   * A CHIP is about one nomination, so its count is the BACKER count, the same
 *     figure the Pledges section states.
 *   * An AGGREGATE spans nominations, and backer counts do not sum -- one fan
 *     backing three nominations on a show would be counted three times, so a
 *     "12 backers" line that is really twelve pledges is a false claim about how
 *     many people care. The aggregates therefore carry a NOMINATION count. It
 *     establishes spread, which is what D7's rule is for, and it says nothing
 *     about a population it has not measured.
 */

import { formatCents } from "@/lib/pledging/shared";

/** Rendered as one string wherever a card has room, split where it must wrap. */
export const PLEDGE_DISCOVERY_COPY = {
  /*
   * chipAmount / chipBackers went with the retired PledgeTotalChip — the money
   * badges compose their labels from `formatCents` + the badge nouns. chipLabel
   * SURVIVES with one renderer left: the generated nomination share image's
   * pledge line (`lib/canvas-share/draw-default.ts`), which states amount and
   * count in one sentence on a surface with no hover to carry the who.
   * P6-R7's vocabulary rule stands — "Pledged", never "raised", never a goal.
   */
  chipLabel: (amountLabel: string, backerCount: number) =>
    `Pledged ${amountLabel} from ${backerCount} ${backerCount === 1 ? "backer" : "backers"}`,

  /**
   * The podcast page's show-level line. A nomination count rather than a backer
   * count, for the reason in this module's docblock.
   */
  showAggregate: (amountLabel: string, nominationCount: number) =>
    `${amountLabel} pledged across ${nominationCount} ${
      nominationCount === 1 ? "nomination" : "nominations"
    } on this show.`,

  /**
   * The speaker page's hero line. Carries the count for the same D7 reason: the
   * brief's phrasing is "$X pledged behind <name>", and a bare amount behind one
   * person reads as one backer's cheque.
   */
  speakerAggregate: (amountLabel: string, speakerName: string, nominationCount: number) =>
    `${amountLabel} pledged behind ${speakerName} across ${nominationCount} ${
      nominationCount === 1 ? "nomination" : "nominations"
    }.`,

  /** The leaderboard row's column header, where a row states a total. */
  rowColumnLabel: "Pledged",

  /**
   * The fan profile's OWNER-ONLY strip (P6a U8, P6-R3).
   *
   * Second person, because only the owner ever reads it -- and deliberately
   * distinct from the LEGACY petition pledges the same page still renders from
   * `get_user_activity_feed` (Friction 5). Those rows say "pledged" too, about a
   * different table and a different product era, so this heading has to be
   * unmistakably the fan's own current list.
   */
  ownerStripTitle: "Your pledges",
  ownerStripManageLink: "Manage your pledges",
} as const;

/**
 * Hand every string to the ONE net in `lib/pledging/__tests__/copyRegister.test.ts`.
 *
 * Enumerated from the exported object rather than re-listed, so a string added
 * here is policed the moment it exists -- the property a transcribed list cannot
 * have, and the reason `collectNominationPledgeCopy` is built the same way.
 * Every plural renders BOTH branches, because the register rules apply to each.
 */
export function collectPledgeDiscoveryCopy(): Array<[string, string]> {
  const c = PLEDGE_DISCOVERY_COPY;
  const money = formatCents(350000);
  return [
    ["discovery.chipLabel", `${c.chipLabel(money, 1)} ${c.chipLabel(money, 4)}`],
    ["discovery.showAggregate", `${c.showAggregate(money, 1)} ${c.showAggregate(money, 3)}`],
    [
      "discovery.speakerAggregate",
      `${c.speakerAggregate(money, "Ada Lovelace", 1)} ${c.speakerAggregate(money, "Ada Lovelace", 2)}`,
    ],
    ["discovery.rowColumnLabel", c.rowColumnLabel],
    ["discovery.ownerStripTitle", c.ownerStripTitle],
    ["discovery.ownerStripManageLink", c.ownerStripManageLink],
  ];
}
