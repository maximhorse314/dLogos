import { useAuthState } from "@/hooks/useAuthState";
import { pledgeDisplayName, type PledgeIdentityFields } from "./pledgeLogic";

/**
 * WHOSE NAME THE SHARE CARD PRINTS.
 *
 * A pledge share card names the backer, and the name it prints has to be the
 * one the nomination lists them under. Two derivations would eventually
 * disagree, and a card that credits "Jane Doe" beside a board row reading
 * "Jane D." — or beside "Anonymous" — undoes the single public-name toggle the
 * pledge step is built around.
 *
 * This file holds that derivation once. It lives beside the flow rather than in
 * `pledgeLogic` for a boring reason worth stating: `pledgeLogic` is pure and
 * this needs the auth state, and the pure half of the answer is already there
 * (`pledgeDisplayName`), so the split is along the same line the rest of the
 * flow uses.
 */

/** The names we already hold for a signed-in fan, as the auth state spells them. */
interface StoredNames {
  firstName?: string | null;
  lastName?: string | null;
}

/**
 * What the fan typed, or what we already hold, in that order.
 *
 * A typed field WINS when it has content, matching the vote write's own
 * coalescing (`usePledgeVoteFirst.ensure` reads `identity?.firstName ??
 * userInfo?.first_name`): a fan who is signed in and still types a name is
 * correcting the record. Blank typed fields fall through, which is the ordinary
 * signed-in case where the step renders no fields at all.
 *
 * The two are asserted to agree by this module's suite rather than by comment:
 * the write's version is inline in a hook mid-refactor, and reaching into it
 * would couple the card to a callback's local variables.
 */
export function resolveBackerIdentity(
  typed: Pick<PledgeIdentityFields, "firstName" | "lastName"> | null,
  stored: StoredNames | null | undefined
): { firstName: string; lastName: string } {
  return {
    firstName: typed?.firstName?.trim() || stored?.firstName?.trim() || "",
    lastName: typed?.lastName?.trim() || stored?.lastName?.trim() || "",
  };
}

/**
 * The name a share card may print, or null.
 *
 * NULL RATHER THAN "Anonymous" — which is what `pledgeDisplayName` returns for a
 * private listing — and never a stand-in like "a fan". Two different refusals
 * for two different surfaces: the board has a row to fill and says the pledge is
 * anonymous; a card has no row, so it carries one fact fewer. Printing
 * "Anonymous" on artwork the fan posts under their own name is noise, and a
 * placeholder would be a claim about a person.
 *
 * An identity with nothing in it also yields null, so a card is never captioned
 * "by ." or "by".
 */
export function backerCardName(
  identity: Pick<PledgeIdentityFields, "firstName" | "lastName">,
  isPublic: boolean
): string | null {
  if (!isPublic) return null;
  const name = pledgeDisplayName(identity, true).trim();
  return name === "" ? null : name;
}

/**
 * The card's name for the fan in front of us: typed fields first, the signed-in
 * identity behind them, and the public-name choice deciding whether either is
 * printed at all.
 */
export function useBackerCardName(
  typed: Pick<PledgeIdentityFields, "firstName" | "lastName"> | null,
  isPublic: boolean
): string | null {
  const { userInfo } = useAuthState();
  return backerCardName(
    resolveBackerIdentity(typed, {
      firstName: userInfo?.first_name,
      lastName: userInfo?.last_name,
    }),
    isPublic
  );
}
