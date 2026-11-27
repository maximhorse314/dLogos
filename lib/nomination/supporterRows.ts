/**
 * THE SUPPORTERS RAIL'S ONE LIST, built from three kinds of support.
 *
 * The rail used to read `nomination_signatures` alone, so it answered "who voted" while
 * calling itself supporters. A booster who never voted and a pledger who never voted were
 * both absent from the list of people supporting the nomination they had put money behind.
 * This merges all three sources into one row per person.
 *
 * IDENTITY IS THE PROFILE ID, AND ONLY THE PROFILE ID. Two contributions merge when they
 * carry the same `profiles.id`; anything without one stays its own row. Merging on display
 * name would fold two different people who both show as "Anonymous" into a single row with
 * somebody else's money on it, which is a worse error than showing one person twice.
 *
 * PRIVACY IS THE CALLER'S, NOT THIS MODULE'S. Signatures arrive already filtered to public
 * ones and the pledge board arrives already filtered by `pledge_on_leaderboard`. Nothing
 * here re-derives who may be shown — a merge step that decided visibility would be a second
 * privacy rule to keep in step with the first.
 */

export type SupporterSort = "recent" | "boosters" | "pledgers";

/**
 * The largest commitment this person made.
 *
 * NOT the rail's avatar colour any more: every supporter wears the standard teal
 * hexagon there, and the gold "pledged" / blue "boosted" chips carry the money
 * distinction, because three ring colours plus two chip colours made one list of
 * people read as five categories. Kept as a derived fact for callers that need to
 * rank or label a row without re-deriving the precedence below.
 */
export type SupporterKind = "voter" | "booster" | "pledger";

export interface SupporterSignature {
  id: string;
  profileId: string | null;
  displayName: string;
  avatarUrl?: string | null;
  createdAt: string | null;
  comment: string | null;
  /** The vote's public ordinal ("Voter #42"), when the caller has it. */
  signatureNumber?: number | null;
}

export interface SupporterMoney {
  id: string;
  profileId: string | null;
  displayName: string;
  avatarUrl?: string | null;
  amountCents: number;
  at: string | null;
}

export interface SupporterRow {
  key: string;
  displayName: string;
  avatarUrl?: string;
  comment: string | null;
  /** The most recent thing this person did, across all three sources. */
  time: string | null;
  boostCents: number;
  pledgeCents: number;
  kind: SupporterKind;
  /** This person's vote ordinal, or null when no vote of theirs reached the list. */
  signatureNumber: number | null;
}

function millis(iso: string | null): number {
  if (!iso) return 0;
  const value = new Date(iso).getTime();
  return Number.isFinite(value) ? value : 0;
}

/**
 * PLEDGER BEATS BOOSTER BEATS VOTER.
 *
 * One label per person, and a person who did more than one thing is named by the largest
 * commitment: a pledge is money against a conversation that may not happen yet, a boost is
 * money spent today, a vote is free. Both amounts still render as their own chips, so
 * precedence never hides what someone gave.
 */
function kindFor(pledgeCents: number, boostCents: number): SupporterKind {
  if (pledgeCents > 0) return "pledger";
  if (boostCents > 0) return "booster";
  return "voter";
}

export function buildSupporterRows(
  sources: {
    signatures?: SupporterSignature[];
    boosts?: SupporterMoney[];
    pledges?: SupporterMoney[];
  },
  sort: SupporterSort,
  limit = 20
): SupporterRow[] {
  const byKey = new Map<string, SupporterRow>();

  /** A profile id merges; anything else is its own row, keyed on the source row. */
  const keyFor = (profileId: string | null, fallback: string) =>
    profileId ? `profile:${profileId}` : `row:${fallback}`;

  const touch = (
    key: string,
    displayName: string,
    avatarUrl: string | null | undefined,
    at: string | null
  ): SupporterRow => {
    const existing = byKey.get(key);
    if (existing) {
      // The most recent contribution wins the timestamp; the first non-empty avatar wins,
      // since a source with no image should not blank one another source supplied.
      if (millis(at) > millis(existing.time)) existing.time = at;
      if (!existing.avatarUrl && avatarUrl) existing.avatarUrl = avatarUrl;
      return existing;
    }
    const created: SupporterRow = {
      key,
      displayName,
      avatarUrl: avatarUrl ?? undefined,
      comment: null,
      time: at,
      boostCents: 0,
      pledgeCents: 0,
      kind: "voter",
      signatureNumber: null,
    };
    byKey.set(key, created);
    return created;
  };

  for (const signature of sources.signatures ?? []) {
    const row = touch(
      keyFor(signature.profileId, `sig:${signature.id}`),
      signature.displayName,
      signature.avatarUrl,
      signature.createdAt
    );
    // Only a signature carries words. Keep the first non-empty one rather than letting a
    // later blank signature clear a comment already shown.
    if (!row.comment && signature.comment?.trim()) row.comment = signature.comment.trim();
    if (row.signatureNumber === null && signature.signatureNumber && signature.signatureNumber > 0) {
      row.signatureNumber = signature.signatureNumber;
    }
  }

  for (const boost of sources.boosts ?? []) {
    const row = touch(
      keyFor(boost.profileId, `boost:${boost.id}`),
      boost.displayName,
      boost.avatarUrl,
      boost.at
    );
    // SUMMED, not replaced: a person can boost the same nomination more than once, and the
    // rail's own "Top Boosters" order is meaningless if it ranks the last boost.
    row.boostCents += boost.amountCents;
  }

  for (const pledge of sources.pledges ?? []) {
    const row = touch(
      keyFor(pledge.profileId, `pledge:${pledge.id}`),
      pledge.displayName,
      pledge.avatarUrl,
      pledge.at
    );
    row.pledgeCents += pledge.amountCents;
  }

  const rows = Array.from(byKey.values());
  for (const row of rows) row.kind = kindFor(row.pledgeCents, row.boostCents);

  const ranked =
    sort === "boosters"
      ? rows
          .filter((row) => row.boostCents > 0)
          .sort((a, b) => b.boostCents - a.boostCents || millis(b.time) - millis(a.time))
      : sort === "pledgers"
        ? rows
            .filter((row) => row.pledgeCents > 0)
            .sort((a, b) => b.pledgeCents - a.pledgeCents || millis(b.time) - millis(a.time))
        : rows.sort((a, b) => millis(b.time) - millis(a.time));

  return ranked.slice(0, limit);
}
